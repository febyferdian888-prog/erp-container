import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { recalcInvoiceStatus } from "@/lib/workflow";
import { syncJournal } from "@/lib/accounting";
import { assertOpen, lockedResponse, paymentLock } from "@/lib/flow-gate";
import { guard } from "@/lib/rbac";
import { referenceCompanyId, userHasCompanyAccess } from "@/lib/company-access";

const TO_VENDOR = "This is a payment to a vendor. Open it from the Vendor payments page.";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    { const denied = await guard(["finance"], "view"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id } = await params;
    const payment = await prisma.payment.findUnique({
      where: { id },
      include: { customer: true },
    });

    if (!payment || !(await userHasCompanyAccess(prisma, session.user.id, payment.companyId))) {
      return NextResponse.json({ error: "Payment not found" }, { status: 404 });
    }
    if (payment.supplierId) return NextResponse.json({ error: TO_VENDOR }, { status: 400 });

    return NextResponse.json(payment);
  } catch (error) {
    console.error("GET /api/payments/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    { const denied = await guard(["finance"], "edit"); if (denied) return denied; }
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const payment = await prisma.payment.findUnique({ where: { id } });
    if (!payment) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const membership = await prisma.userMembership.findFirst({
      where: { userId: session.user.id, companyId: payment.companyId },
    });
    if (!membership) {
      return NextResponse.json({ error: "No access" }, { status: 403 });
    }
    if (payment.supplierId) return NextResponse.json({ error: TO_VENDOR }, { status: 400 });

    const body = await req.json();
    const { paymentDate, ...rest } = body;
    if (rest.amount !== undefined && (!Number.isFinite(Number(rest.amount)) || Number(rest.amount) <= 0)) {
      return NextResponse.json({ error: "The payment amount must be greater than 0" }, { status: 400 });
    }
    if (paymentDate !== undefined && Number.isNaN(new Date(paymentDate).getTime())) {
      return NextResponse.json({ error: "Invalid payment date" }, { status: 400 });
    }
    const before = payment.referenceId;
    const after: string | null = "referenceId" in rest ? rest.referenceId || null : before;
    if (after && (await referenceCompanyId(prisma, "Invoice", after)) !== payment.companyId) {
      return NextResponse.json({ error: "This invoice does not belong to the same company" }, { status: 400 });
    }
    if (after && after !== before) assertOpen(await paymentLock(prisma, await prisma.invoice.findUniqueOrThrow({ where: { id: after } })));
    const amount = rest.amount === undefined ? Number(payment.amount) : Number(rest.amount);

    const updated = await prisma.$transaction(async (tx) => {
      if (before !== after || amount !== Number(payment.amount)) {
        if (before) await tx.invoice.update({ where: { id: before }, data: { paidAmount: { decrement: payment.amount } } });
        if (after) await tx.invoice.update({ where: { id: after }, data: { paidAmount: { increment: amount } } });
        await tx.paymentAllocation.deleteMany({ where: { paymentId: id } });
        if (after) await tx.paymentAllocation.create({ data: { paymentId: id, invoiceId: after, amount } });
      }
      return tx.payment.update({
        where: { id },
        data: {
          ...rest,
          customerId: rest.customerId || null,
          referenceType: after ? "Invoice" : null,
          referenceId: after,
          paymentDate: paymentDate ? new Date(paymentDate) : undefined,
        },
        include: { customer: true },
      });
    });

    // Refreshed after commit: the sync hooks skip rows still inside a transaction.
    for (const invoiceId of new Set([before, after])) if (invoiceId) await recalcInvoiceStatus(prisma, invoiceId);
    await syncJournal(prisma, "Payment", id);

    return NextResponse.json(updated);
  } catch (error) {
    const locked = lockedResponse(error);
    if (locked) return locked;
    console.error("PUT /api/payments/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    { const denied = await guard(["finance"], "edit"); if (denied) return denied; }
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const payment = await prisma.payment.findUnique({ where: { id } });
    if (!payment) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const membership = await prisma.userMembership.findFirst({
      where: { userId: session.user.id, companyId: payment.companyId },
    });
    if (!membership) {
      return NextResponse.json({ error: "No access" }, { status: 403 });
    }
    if (payment.supplierId) return NextResponse.json({ error: TO_VENDOR }, { status: 400 });

    const hasInvoiceRef = payment.referenceType === "Invoice" && !!payment.referenceId;

    await prisma.$transaction(async (tx) => {
      if (hasInvoiceRef) {
        await tx.invoice.update({
          where: { id: payment.referenceId as string },
          data: { paidAmount: { decrement: payment.amount } },
        });
      }
      await tx.payment.delete({ where: { id } });
    });

    // Outside the transaction: the accounting-sync middleware skips writes made
    // mid-transaction (row isn't committed yet), so the journal and status
    // recalculation are done explicitly here once the delete has committed.
    if (hasInvoiceRef) {
      await recalcInvoiceStatus(prisma, payment.referenceId as string);
    }
    await syncJournal(prisma, "Payment", id);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/payments/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
