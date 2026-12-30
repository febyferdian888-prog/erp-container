import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { guard } from "@/lib/rbac";
import { userHasCompanyAccess } from "@/lib/company-access";
import { ApprovalRequiredError, assertReleaseAllowed } from "@/lib/approval";
import { assertOpen, lockedResponse, purchaseLock } from "@/lib/flow-gate";
import { ensureAutoGoodsReceipt } from "@/lib/goods-receipt";
import { loadPoStages } from "@/lib/po-workflow";
import { nextNumber, withNextNumber } from "@/lib/document-number";

const r2 = (n: number) => Math.round(n * 100) / 100;

// One-click next steps for a PO: send to vendor, record vendor confirmation, and raise the
// down-payment bill that Finance pays before the vendor starts work.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    { const denied = await guard(["purchasing"], "edit"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || !session.user.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const { action } = await req.json();

    const po = await prisma.purchaseOrder.findFirst({
      where: { id, deletedAt: null },
      include: { items: true, sources: { select: { soId: true } }, supplier: { select: { name: true } } },
    });
    if (!po || !(await userHasCompanyAccess(prisma, session.user.id, po.companyId))) {
      return NextResponse.json({ error: "Purchase Order not found" }, { status: 404 });
    }

    const subtotal = po.items.reduce((s, i) => s + Number(i.subtotal), 0);
    const stage = (await loadPoStages(prisma, [id]))[id];

    if (action === "send") {
      if (po.status !== "draft") return NextResponse.json({ error: "This PO has already been sent" }, { status: 400 });
      assertOpen(await purchaseLock(prisma, po));
      try {
        await assertReleaseAllowed(prisma, "PurchaseOrder", id, subtotal, po.status, "sent");
      } catch (e) {
        if (e instanceof ApprovalRequiredError) return NextResponse.json({ error: e.message, code: "APPROVAL_REQUIRED" }, { status: 400 });
        throw e;
      }
      await withNextNumber(() => prisma.$transaction(async (tx) => {
        await tx.purchaseOrder.update({ where: { id }, data: { status: "sent" } });
        await ensureAutoGoodsReceipt(tx, id, session.user!.email!);
      }));
      return NextResponse.json({ ok: true });
    }

    if (action === "confirm") {
      if (po.status !== "sent") return NextResponse.json({ error: "The PO must be sent before it can be confirmed" }, { status: 400 });
      if (Number(po.dpPercent) > 0 && !(stage.dpBill && stage.dpBill.status !== "draft" && stage.dpBill.paidAmount + 0.5 >= stage.dpBill.grandTotal)) {
        return NextResponse.json({ error: "Finance has not paid the DP. Create the DP bill and wait for its payment first." }, { status: 400 });
      }
      await withNextNumber(() => prisma.$transaction(async (tx) => {
        await tx.purchaseOrder.update({ where: { id }, data: { status: "confirmed" } });
        await ensureAutoGoodsReceipt(tx, id, session.user!.email!);
      }));
      return NextResponse.json({ ok: true });
    }

    if (action === "dp_bill") {
      const dpPercent = Number(po.dpPercent);
      if (!["sent", "confirmed"].includes(po.status)) return NextResponse.json({ error: "Send the PO to the vendor before requesting the DP" }, { status: 400 });
      if (dpPercent <= 0) return NextResponse.json({ error: "This PO has no DP. Enter the DP percentage on the PO." }, { status: 400 });
      if (stage.dpBill) return NextResponse.json({ error: `A DP bill already exists: ${stage.dpBill.billNumber}` }, { status: 400 });

      const totalAmount = r2((subtotal * dpPercent) / 100);
      const ppn = Number(po.ppnPercent);
      const taxAmount = r2((totalAmount * ppn) / 100);
      const today = new Date();
      const due = new Date(today.getTime() + 3 * 86400000);

      const bill = await prisma.bill.create({
        data: {
          companyId: po.companyId,
          supplierId: po.supplierId,
          poId: po.id,
          soId: po.soId || po.sources[0]?.soId || null,
          billKind: "down_payment",
          status: "draft",
          billNumber: await nextNumber(prisma, "BILL", po.companyId),
          billDate: today,
          dueDate: due,
          paymentTerms: "DP",
          ppnPercent: ppn,
          totalAmount,
          taxAmount,
          grandTotal: r2(totalAmount + taxAmount),
          notes: `Down payment (DP) ${dpPercent}% for ${po.poNumber}, ${po.supplier?.name ?? ""}. The final bill covers only the balance after the DP.`,
          createdBy: session.user.email,
          items: {
            create: [
              {
                lineNumber: 1,
                description: `Down payment (DP) ${dpPercent}% ${po.poNumber}`,
                quantity: 1,
                unit: "lot",
                unitPrice: totalAmount,
                subtotal: totalAmount,
                soId: po.soId || po.sources[0]?.soId || null,
              },
            ],
          },
        },
      });
      return NextResponse.json({ ok: true, billId: bill.id, billNumber: bill.billNumber });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error) {
    const locked = lockedResponse(error);
    if (locked) return locked;
    console.error("POST /api/purchase-orders/[id]/advance error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    { const denied = await guard(["purchasing"], "view"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { id } = await params;
    const po = await prisma.purchaseOrder.findFirst({ where: { id, deletedAt: null }, select: { companyId: true } });
    if (!po || !(await userHasCompanyAccess(prisma, session.user.id, po.companyId))) {
      return NextResponse.json({ error: "Purchase order not found" }, { status: 404 });
    }
    return NextResponse.json((await loadPoStages(prisma, [id]))[id]);
  } catch (error) {
    console.error("GET /api/purchase-orders/[id]/advance error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
