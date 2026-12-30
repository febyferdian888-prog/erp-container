import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { recalcSalesOrderStatus } from "@/lib/workflow";
import { formatMdaInvoiceNumber, nextInvoiceSequence, withNextNumber } from "@/lib/document-number";
import { getAccess, guard } from "@/lib/rbac";
import { can } from "@/lib/rbac-shared";
import { FLOW } from "@/lib/flow";
import { assertOpen, invoicingLock, lockedResponse } from "@/lib/flow-gate";
import { billingTrouble, INVOICE_KIND, isAdvance, stagedLines, type InvoiceKind } from "@/lib/billing";
import { dueDateFor } from "@/lib/payment-terms";
import { renderInvoiceKwitansi } from "@/lib/invoice-kwitansi";

class NotInvoiceableError extends Error {}

export async function GET(req: NextRequest) {
  try {
    { const denied = await guard(["sales", "finance"], "view"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      include: { memberships: true },
    });

    if (!user?.memberships.length) {
      return NextResponse.json({ error: "No company access" }, { status: 403 });
    }

    const companyIds = user.memberships.map((m: any) => m.companyId);

    const invoices = await prisma.invoice.findMany({
      where: {
        companyId: { in: companyIds },
        deletedAt: null,
      },
      include: {
        customer: { select: { name: true } },
      },
      orderBy: [{ invoiceDate: "desc" }, { invoiceNumber: "desc" }],
    });

    return NextResponse.json(invoices);
  } catch (error) {
    console.error("GET /api/invoices error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    { const denied = await guard(["sales", "finance"], "edit"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { companyId, customerId, soId, invoiceDate, dueDate, paymentTerms, ppnPercent, notes, items, pphAmount, pphProofNumber, pphProofDate, amount } =
      body;
    const kind = (body.kind ?? "full") as InvoiceKind;

    const membership = await prisma.userMembership.findFirst({
      where: { userId: session.user.id, companyId },
    }).catch(() => null);

    if (!membership) {
      return NextResponse.json({ error: "No access" }, { status: 403 });
    }

    if (!soId) {
      return NextResponse.json({ error: "Choose the Sales Order this invoice is for." }, { status: 400 });
    }
    if (!(kind in INVOICE_KIND)) return NextResponse.json({ error: "Unknown kind of invoice" }, { status: 400 });
    const invDate = new Date(invoiceDate);
    const termsDue = dueDateFor(String(invoiceDate || "").slice(0, 10), paymentTerms);
    const ppn = ppnPercent ?? 11;
    // Tax withheld counts as money settled, which only Finance records.
    const access = await getAccess();
    const mayWithhold = !!access && can(access.perms, ["finance"], "edit");

    // The number is read before the order: a second try then sees the invoice that took it, and every rule is checked again.
    const invoice = await withNextNumber(async () => {
      const existingInvoiceNumbers = (
        await prisma.invoice.findMany({ where: { companyId }, select: { invoiceNumber: true } })
      ).map((i) => i.invoiceNumber);
      const invoiceNumber = formatMdaInvoiceNumber(nextInvoiceSequence(existingInvoiceNumbers), invDate);

      const order = await prisma.salesOrder.findFirst({
        where: { id: soId, companyId, deletedAt: null, status: { not: "cancelled" } },
        select: {
          status: true, billing: true, dpPercent: true, poNumber: true, items: { orderBy: { lineNumber: "asc" } },
          invoices: { where: { deletedAt: null, status: { not: "cancelled" } }, orderBy: { createdAt: "asc" }, select: { id: true, invoiceNumber: true, kind: true, status: true, totalAmount: true } },
        },
      });
      if (!order) throw new NotInvoiceableError("This Sales Order was cancelled or deleted.");
      const share = Math.round(Number(amount) || 0);
      const trouble = billingTrouble(order, kind, share, order.invoices);
      if (trouble) throw new NotInvoiceableError(trouble);
      if (isAdvance(order.billing) && order.status === "draft") throw new NotInvoiceableError("This Sales Order is still a draft. Confirm it before making the invoice.");
      assertOpen(await invoicingLock(prisma, soId, kind));

      // Staged invoices follow from the order and the invoices before it, not from what was sent.
      const lines = kind === "full" ? items || [] : stagedLines(kind, share, order, order.invoices);
      const lineItems = lines.map((item: any, index: number) => ({
        lineNumber: item.lineNumber ?? index + 1,
        partNumber: item.partNumber,
        description: item.description,
        quantity: item.quantity,
        unit: item.unit,
        unitPrice: item.unitPrice,
        subtotal: item.subtotal,
        notes: item.notes,
      }));
      const subtotal = lineItems.reduce((sum: number, i: any) => sum + Number(i.subtotal || 0), 0);
      const taxAmount = (subtotal * ppn) / 100;
      const grandTotal = subtotal + taxAmount;
      const pph = mayWithhold ? Math.min(Math.max(Number(pphAmount) || 0, 0), grandTotal) : 0;

      return prisma.invoice.create({
        data: {
          companyId,
          customerId,
          soId: soId || null,
          invoiceNumber,
          invoiceDate: new Date(invoiceDate),
          dueDate: termsDue ? new Date(termsDue) : dueDate ? new Date(dueDate) : null,
          paymentTerms,
          ppnPercent: ppn,
          totalAmount: subtotal,
          taxAmount,
          grandTotal,
          paidAmount: pph, // tax withheld by the customer counts as settled
          pphAmount: pph,
          pphPercent: subtotal > 0 ? Math.round((pph / subtotal) * 10000) / 100 : 0,
          pphProofNumber: pphProofNumber || null,
          pphProofDate: pphProofDate ? new Date(pphProofDate) : null,
          notes,
          kind,
          status: "draft",
          flow: FLOW,
          items: { create: lineItems },
        },
        include: { customer: true, items: true },
      });
    });

    await recalcSalesOrderStatus(prisma, invoice.soId);

    // Kwitansi is part of the billing pack, so it is issued together with the invoice.
    try {
      const kw = await renderInvoiceKwitansi(prisma, invoice.id);
      if (kw) {
        await prisma.attachment.create({
          data: {
            referenceType: "Invoice",
            referenceId: invoice.id,
            fileName: `${kw.number}.pdf`,
            fileSize: kw.buffer.length,
            fileType: "pdf",
            mimeType: "application/pdf",
            data: kw.buffer,
            uploadedBy: session.user.email,
          },
        });
      }
    } catch (e) {
      console.error("Auto kwitansi failed for invoice", invoice.id, e);
    }

    return NextResponse.json(invoice, { status: 201 });
  } catch (error) {
    const locked = lockedResponse(error);
    if (locked) return locked;
    if (error instanceof NotInvoiceableError) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("POST /api/invoices error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
