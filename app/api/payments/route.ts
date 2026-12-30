import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { recalcInvoiceStatus } from "@/lib/workflow";
import { syncJournal } from "@/lib/accounting";
import { nextReceiptNumber } from "@/lib/document-number";
import { computeInvoiceMoney } from "@/lib/invoice-money";
import { assertOpen, lockedResponse, paymentLock } from "@/lib/flow-gate";
import { guard } from "@/lib/rbac";
import { referenceCompanyId, userHasCompanyAccess } from "@/lib/company-access";

export async function GET(req: NextRequest) {
  try {
    { const denied = await guard(["finance"], "view"); if (denied) return denied; }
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

    const payments = await prisma.payment.findMany({
      where: { companyId: { in: companyIds }, supplierId: null },
      include: { customer: { select: { name: true } } },
      orderBy: [{ paymentDate: "desc" }, { paymentNumber: "desc" }],
    });

    return NextResponse.json(payments);
  } catch (error) {
    console.error("GET /api/payments error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    { const denied = await guard(["finance"], "edit"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const {
      companyId,
      customerId,
      referenceType,
      referenceId,
      paymentDate,
      amount,
      method,
      bankAccount,
      description,
      notes,
    } = body;

    if (!(await userHasCompanyAccess(prisma, session.user.id, companyId))) {
      return NextResponse.json({ error: "No access" }, { status: 403 });
    }
    const amountNum = Number(amount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      return NextResponse.json({ error: "The payment amount must be greater than 0" }, { status: 400 });
    }
    if (!paymentDate || Number.isNaN(new Date(paymentDate).getTime())) {
      return NextResponse.json({ error: "Invalid payment date" }, { status: 400 });
    }
    if (customerId && !(await prisma.customer.findFirst({ where: { id: customerId, companyId }, select: { id: true } }))) {
      return NextResponse.json({ error: "Customer does not belong to this company" }, { status: 400 });
    }
    if (referenceType || referenceId) {
      if (referenceType !== "Invoice" || !referenceId || (await referenceCompanyId(prisma, referenceType, referenceId)) !== companyId) {
        return NextResponse.json({ error: "Invoice reference does not belong to this company" }, { status: 400 });
      }
    }

    const invoice = referenceId ? await prisma.invoice.findUniqueOrThrow({ where: { id: referenceId } }) : null;
    if (invoice) assertOpen(await paymentLock(prisma, invoice));

    const settles = !!invoice && amountNum >= computeInvoiceMoney(invoice).balanceDue - 0.5;
    const paymentNumber = await nextReceiptNumber(prisma, companyId, invoice, settles);

    const payment = await prisma.$transaction(async (tx) => {
      const created = await tx.payment.create({
        data: {
          companyId,
          customerId: customerId || null,
          referenceType: referenceType || null,
          referenceId: referenceId || null,
          paymentNumber,
          paymentDate: new Date(paymentDate),
          amount: amountNum,
          method,
          bankAccount,
          description,
          notes,
          status: "recorded",
          ...(referenceType === "Invoice" && referenceId
            ? { allocations: { create: [{ invoiceId: referenceId, amount: amountNum }] } }
            : {}),
        },
        include: { customer: true },
      });
      if (referenceType === "Invoice" && referenceId) {
        await tx.invoice.update({ where: { id: referenceId }, data: { paidAmount: { increment: amountNum } } });
      }
      return created;
    });

    // Status and journals are refreshed after commit: the sync hooks skip rows still inside a transaction.
    if (referenceType === "Invoice" && referenceId) await recalcInvoiceStatus(prisma, referenceId);
    await syncJournal(prisma, "Payment", payment.id);

    return NextResponse.json(payment, { status: 201 });
  } catch (error) {
    const locked = lockedResponse(error);
    if (locked) return locked;
    console.error("POST /api/payments error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
