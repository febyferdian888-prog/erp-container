import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { guard } from "@/lib/rbac";
import { userHasCompanyAccess } from "@/lib/company-access";
import { nextNumber } from "@/lib/document-number";
import { parseTaxInvoiceNumber } from "@/lib/tax-invoice";
import { expectedFromLines, isDpDeductionLine, refreshBillMatch } from "@/lib/three-way-match";

const r2 = (n: number) => Math.round(n * 100) / 100;

async function loadPo(id: string, userId: string) {
  const po = await prisma.purchaseOrder.findFirst({
    where: { id, deletedAt: null },
    include: { items: true, sources: { select: { soId: true } }, supplier: { select: { name: true } } },
  });
  if (!po || !(await userHasCompanyAccess(prisma, userId, po.companyId))) return null;
  return po;
}

// Vendor bills for one PO (down payment and invoice). A bill starts as "draft" =
// waiting for the vendor's document; once purchasing uploads the PDF and marks it received
// it becomes payable for Finance.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    { const denied = await guard(["purchasing", "finance"], "view"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { id } = await params;
    const po = await loadPo(id, session.user.id);
    if (!po) return NextResponse.json({ error: "Purchase order not found" }, { status: 404 });

    const bills = await prisma.bill.findMany({
      where: { poId: id, deletedAt: null, status: { not: "cancelled" } },
      orderBy: { createdAt: "asc" },
      select: {
        id: true, billNumber: true, billKind: true, status: true, vendorInvoiceNumber: true, billDate: true, dueDate: true,
        totalAmount: true, ppnPercent: true, taxAmount: true, grandTotal: true, paidAmount: true, pphAmount: true,
        matchStatus: true, matchNote: true, matchOverrideAt: true, matchOverrideBy: true, matchOverrideNote: true,
        vendorTaxInvoiceNumber: true, vendorTaxInvoiceDate: true,
      },
    });
    const subtotal = po.items.reduce((s, i) => s + Number(i.subtotal), 0);
    const dpTotal = bills.filter((b) => b.billKind === "down_payment").reduce((s, b) => s + Number(b.totalAmount), 0);
    return NextResponse.json({
      poNumber: po.poNumber,
      ppnPercent: Number(po.ppnPercent),
      poSubtotal: subtotal,
      suggestedInvoiceAmount: Math.max(r2(subtotal - dpTotal), 0),
      bills: bills.map((b) => ({
        ...b,
        totalAmount: Number(b.totalAmount), ppnPercent: Number(b.ppnPercent), taxAmount: Number(b.taxAmount),
        grandTotal: Number(b.grandTotal), paidAmount: Number(b.paidAmount), pphAmount: Number(b.pphAmount),
      })),
    });
  } catch (error) {
    console.error("GET /api/purchase-orders/[id]/bills error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    { const denied = await guard(["purchasing"], "edit"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || !session.user.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { id } = await params;
    const po = await loadPo(id, session.user.id);
    if (!po) return NextResponse.json({ error: "Purchase order not found" }, { status: 404 });
    if (po.status === "draft" || po.status === "cancelled") {
      return NextResponse.json({ error: "Vendor bills are recorded after the PO is sent to the vendor" }, { status: 400 });
    }

    const body = await req.json();

    // Placeholder bill (draft) so a PDF can be attached to it before it is marked received.
    if (body.action === "create") {
      const kind = body.kind === "down_payment" ? "down_payment" : "regular";
      const subtotal = po.items.reduce((s, i) => s + Number(i.subtotal), 0);
      const existing = await prisma.bill.findMany({ where: { poId: id, deletedAt: null, status: { not: "cancelled" } }, select: { billKind: true, totalAmount: true } });
      if (kind === "down_payment" && existing.some((b) => b.billKind === "down_payment")) {
        return NextResponse.json({ error: "A DP bill for this PO already exists" }, { status: 400 });
      }
      const dpTotal = existing.filter((b) => b.billKind === "down_payment").reduce((s, b) => s + Number(b.totalAmount), 0);
      const base = kind === "down_payment" ? (subtotal * Number(po.dpPercent)) / 100 : Math.max(subtotal - dpTotal, 0);
      const totalAmount = r2(Number(body.totalAmount) > 0 ? Number(body.totalAmount) : base);
      const ppn = Number(po.ppnPercent);
      const taxAmount = r2((totalAmount * ppn) / 100);
      const billNumber = await nextNumber(prisma, "BILL", po.companyId);
      const soId = po.soId || po.sources[0]?.soId || null;
      const bill = await prisma.bill.create({
        data: {
          companyId: po.companyId, supplierId: po.supplierId, poId: po.id, soId, billKind: kind, status: "draft",
          billNumber, billDate: new Date(),
          ppnPercent: ppn, totalAmount, taxAmount, grandTotal: r2(totalAmount + taxAmount),
          notes: kind === "down_payment" ? `Down payment (DP) for ${po.poNumber}` : `Vendor bill for ${po.poNumber}`,
          createdBy: session.user.email,
          items: {
            create: [{
              lineNumber: 1, soId, unit: "lot", quantity: 1, unitPrice: totalAmount, subtotal: totalAmount,
              description: kind === "down_payment" ? `Down payment (DP) ${po.poNumber}` : `Bill ${po.poNumber}`,
            }],
          },
        },
        select: { id: true, billNumber: true },
      });
      return NextResponse.json(bill, { status: 201 });
    }

    // Drop a placeholder bill that never got its PDF (e.g. the upload failed).
    if (body.action === "discard_draft") {
      await prisma.bill.updateMany({ where: { id: body.billId, poId: id, status: "draft", deletedAt: null }, data: { deletedAt: new Date() } });
      return NextResponse.json({ ok: true });
    }

    // A bill built from ticked PO lines: SCM ticks the lines that are on the vendor's invoice.
    // Any DP already billed is deducted pro rata, since the vendor's invoice nets it off.
    if (body.action === "create_from_items") {
      const ids: string[] = Array.isArray(body.itemIds) ? body.itemIds : [];
      const lines = po.items.filter((i) => ids.includes(i.id) && Number(i.quantity) - Number(i.invoicedQty) > 0.0001);
      if (!lines.length) return NextResponse.json({ error: "Choose at least one item that has not been billed" }, { status: 400 });

      const poSubtotal = po.items.reduce((sum, i) => sum + Number(i.subtotal), 0);
      const dpBills = await prisma.bill.findMany({
        where: { poId: id, deletedAt: null, billKind: "down_payment", status: { not: "cancelled" } },
        select: { totalAmount: true },
      });
      const dpTotal = dpBills.reduce((sum, b) => sum + Number(b.totalAmount), 0);
      const lineValues = lines.map((i) => ({ item: i, qty: Number(i.quantity) - Number(i.invoicedQty), amount: r2((Number(i.quantity) - Number(i.invoicedQty)) * Number(i.unitPrice)) }));
      const itemsSubtotal = r2(lineValues.reduce((sum, l) => sum + l.amount, 0));
      const dpDeduct = poSubtotal > 0 && dpTotal > 0 ? r2(Math.min(dpTotal * (itemsSubtotal / poSubtotal), itemsSubtotal)) : 0;
      const totalAmount = r2(itemsSubtotal - dpDeduct);
      const ppn = Number(po.ppnPercent);
      const taxAmount = r2((totalAmount * ppn) / 100);
      const billNumber = await nextNumber(prisma, "BILL", po.companyId);
      const soId = po.soId || po.sources[0]?.soId || null;

      const created = await prisma.bill.create({
        data: {
          companyId: po.companyId, supplierId: po.supplierId, poId: po.id, soId, billKind: "regular", status: "draft",
          billNumber, billDate: new Date(),
          ppnPercent: ppn, totalAmount, taxAmount, grandTotal: r2(totalAmount + taxAmount),
          notes: `Vendor bill for ${po.poNumber}`,
          createdBy: session.user.email,
          items: {
            create: [
              ...lineValues.map((l, idx) => ({
                lineNumber: idx + 1, poItemId: l.item.id, soId, description: l.item.description,
                quantity: l.qty, unit: l.item.unit, unitPrice: Number(l.item.unitPrice), subtotal: l.amount,
              })),
              ...(dpDeduct > 0
                ? [{ lineNumber: lineValues.length + 1, soId, description: "Less down payment (DP) already billed", quantity: 1, unit: "lot", unitPrice: -dpDeduct, subtotal: -dpDeduct }]
                : []),
            ],
          },
        },
        select: { id: true, billNumber: true },
      });
      return NextResponse.json({ ...created, suggestedTotal: totalAmount, itemsSubtotal, dpDeduct }, { status: 201 });
    }

    // The vendor's document has arrived: needs the PDF on file, then the bill becomes payable.
    if (body.action === "receive") {
      const bill = await prisma.bill.findFirst({ where: { id: body.billId, poId: id, deletedAt: null } });
      if (!bill) return NextResponse.json({ error: "Bill not found" }, { status: 404 });
      if (bill.status !== "draft") return NextResponse.json({ error: "This bill is already recorded as received" }, { status: 400 });

      const files = await prisma.attachment.count({ where: { referenceType: "Bill", referenceId: bill.id, deletedAt: null } });
      if (files === 0) return NextResponse.json({ error: "Upload the vendor's bill PDF first" }, { status: 400 });

      const vendorRef = String(body.vendorInvoiceNumber || "").trim();
      if (!vendorRef) return NextResponse.json({ error: "The vendor invoice number is required" }, { status: 400 });
      const billDate = new Date(body.billDate);
      if (Number.isNaN(billDate.getTime())) return NextResponse.json({ error: "Invalid bill date" }, { status: 400 });
      const dueDate = body.dueDate ? new Date(body.dueDate) : null;
      if (dueDate && Number.isNaN(dueDate.getTime())) return NextResponse.json({ error: "Invalid due date" }, { status: 400 });
      const totalAmount = r2(Number(body.totalAmount));
      if (!Number.isFinite(totalAmount) || totalAmount <= 0) return NextResponse.json({ error: "The bill amount must be greater than 0" }, { status: 400 });
      const ppn = Number.isFinite(Number(body.ppnPercent)) ? Math.max(Number(body.ppnPercent), 0) : Number(bill.ppnPercent);

      const dup = await prisma.bill.findFirst({
        where: { companyId: po.companyId, supplierId: po.supplierId, deletedAt: null, id: { not: bill.id }, vendorInvoiceNumber: { equals: vendorRef, mode: "insensitive" } },
        select: { billNumber: true },
      });
      if (dup) return NextResponse.json({ error: `Vendor invoice ${vendorRef} was already entered as ${dup.billNumber}` }, { status: 400 });

      // Faktur pajak masukan: needed to credit the PPN, so a bill with PPN does not come in without one.
      let vendorFp: string | null = null;
      const fpRaw = String(body.vendorTaxInvoiceNumber ?? "").trim();
      if (fpRaw || ppn > 0) {
        const fp = parseTaxInvoiceNumber(fpRaw);
        if (!fp.ok) return NextResponse.json({ error: fp.error.replace("Tax invoice number", "Vendor tax invoice number") }, { status: 400 });
        vendorFp = fp.value;
        const fpDup = await prisma.bill.findFirst({
          where: { companyId: po.companyId, supplierId: po.supplierId, deletedAt: null, id: { not: bill.id }, vendorTaxInvoiceNumber: vendorFp },
          select: { billNumber: true },
        });
        if (fpDup) return NextResponse.json({ error: `Tax invoice ${vendorFp} is already used on ${fpDup.billNumber}` }, { status: 400 });
      }
      const fpDate = body.vendorTaxInvoiceDate ? new Date(body.vendorTaxInvoiceDate) : null;
      if (fpDate && Number.isNaN(fpDate.getTime())) return NextResponse.json({ error: "Invalid tax invoice date" }, { status: 400 });

      const taxAmount = r2((totalAmount * ppn) / 100);
      const billLines = await prisma.billItem.findMany({ where: { billId: bill.id }, orderBy: { lineNumber: "asc" } });
      const linked = billLines.filter((l) => l.poItemId);
      // Frozen before the lines are rewritten to the vendor's total: this is what the PO says the bill should be.
      const expectedAmount = linked.length ? expectedFromLines(billLines) : null;
      if (linked.length === 0) {
        await prisma.billItem.updateMany({ where: { billId: bill.id, lineNumber: 1 }, data: { unitPrice: totalAmount, subtotal: totalAmount } });
      } else {
        // Keep the lines in step with the vendor's invoice total: one adjustment line takes any difference.
        const linkedSum = r2(linked.reduce((sum, l) => sum + Number(l.subtotal), 0));
        const others = billLines.filter((l) => !l.poItemId && !isDpDeductionLine(l.description));
        const base = linkedSum + others.reduce((sum, l) => sum + Number(l.subtotal), 0);
        const diff = r2(totalAmount - base);
        await prisma.billItem.deleteMany({ where: { billId: bill.id, poItemId: null, description: { in: billLines.filter((l) => !l.poItemId && isDpDeductionLine(l.description)).map((l) => l.description) } } });
        if (Math.abs(diff) > 0.005) {
          await prisma.billItem.create({
            data: { billId: bill.id, lineNumber: Math.max(...billLines.map((l) => l.lineNumber)) + 1, description: "Adjustment to the vendor invoice (DP deduction / difference)", quantity: 1, unit: "lot", unitPrice: diff, subtotal: diff, soId: bill.soId },
          });
        }
        for (const l of linked) {
          const poItem = po.items.find((i) => i.id === l.poItemId);
          if (!poItem) continue;
          const next = Math.min(Number(poItem.invoicedQty) + Number(l.quantity), Number(poItem.quantity));
          await prisma.purchaseOrderItem.update({ where: { id: poItem.id }, data: { invoicedQty: next } });
        }
      }
      await prisma.bill.update({
        where: { id: bill.id },
        data: {
          status: "received", vendorInvoiceNumber: vendorRef, vendorTaxInvoiceNumber: vendorFp, vendorTaxInvoiceDate: fpDate, billDate, dueDate, ppnPercent: ppn,
          totalAmount, taxAmount, grandTotal: r2(totalAmount + taxAmount),
          ...(expectedAmount != null ? { expectedAmount } : {}),
        },
      });
      const match = await refreshBillMatch(prisma, bill.id);
      return NextResponse.json({ ok: true, match: match ? { status: match.status, note: match.note } : null });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error) {
    console.error("POST /api/purchase-orders/[id]/bills error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
