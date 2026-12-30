import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { paymentLock } from "@/lib/flow-gate";
import { guard } from "@/lib/rbac";
import { computeInvoiceMoney } from "@/lib/invoice-money";
import { recalcInvoiceStatus } from "@/lib/workflow";
import { nextReceiptNumber } from "@/lib/document-number";
import { syncJournal } from "@/lib/accounting";

export const maxDuration = 30;

// Finance verifies the money actually landed; approving is what records the Payment.
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    { const denied = await guard(["finance"], "edit"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      include: { memberships: { where: { isActive: true } } },
    });
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const { decision, reviewNotes } = await req.json();
    if (decision !== "approved" && decision !== "rejected") {
      return NextResponse.json({ error: "decision must be approved or rejected" }, { status: 400 });
    }

    const result = await prisma.$transaction(async (tx) => {
      const report = await tx.paymentReport.findUnique({ where: { id }, include: { invoice: true } });
      if (!report || !user.memberships.some((m) => m.companyId === report.companyId)) {
        return { error: "Report not found", code: 404 };
      }
      if (report.status !== "pending") return { error: "This report has already been decided", code: 400 };

      if (decision === "rejected") {
        const updated = await tx.paymentReport.update({
          where: { id },
          data: { status: "rejected", reviewedBy: user.id, reviewedAt: new Date(), reviewNotes: reviewNotes || null },
        });
        return { report: updated };
      }

      const closed = await paymentLock(tx, report.invoice);
      if (closed) return { error: closed.message, code: 409 };

      const money = computeInvoiceMoney(report.invoice);
      if (Number(report.amount) > money.balanceDue + 0.5) {
        return { error: "The amount exceeds the current balance (another payment may have been recorded)", code: 400 };
      }

      const payment = await tx.payment.create({
        data: {
          companyId: report.companyId,
          customerId: report.invoice.customerId,
          referenceType: "Invoice",
          referenceId: report.invoiceId,
          paymentNumber: await nextReceiptNumber(tx, report.companyId, report.invoice, Number(report.amount) >= money.balanceDue - 0.5),
          paymentDate: report.paidDate,
          amount: report.amount,
          method: report.method,
          description: `Payment for invoice ${report.invoice.invoiceNumber}`,
          notes: report.notes,
          status: "recorded",
          createdBy: user.id,
          allocations: { create: [{ invoiceId: report.invoiceId, amount: report.amount }] },
        },
      });
      await tx.invoice.update({ where: { id: report.invoiceId }, data: { paidAmount: { increment: report.amount } } });
      await recalcInvoiceStatus(tx, report.invoiceId);
      const updated = await tx.paymentReport.update({
        where: { id },
        data: { status: "approved", reviewedBy: user.id, reviewedAt: new Date(), reviewNotes: reviewNotes || null, paymentId: payment.id },
      });
      return { report: updated, invoiceId: report.invoiceId, paymentId: payment.id };
    });

    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.code });

    // The write-hooks that post journal entries skip rows created inside an interactive
    // transaction (the row isn't committed yet when they'd run), so sync them explicitly now.
    if (result.invoiceId) await syncJournal(prisma, "Invoice", result.invoiceId);
    if (result.paymentId) await syncJournal(prisma, "Payment", result.paymentId);

    return NextResponse.json(result.report);
  } catch (error) {
    console.error("PUT /api/payment-reports/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
