import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getAccess, guard } from "@/lib/rbac";
import { userHasCompanyAccess } from "@/lib/company-access";

const refuse = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** The customer agreed the invoice is correct: from here on it is a receivable Finance can collect. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    { const denied = await guard(["sales", "finance"], "edit"); if (denied) return denied; }
    const access = await getAccess();
    const { id } = await params;
    const { name, date, undo } = (await req.json()) as { name?: string; date?: string; undo?: boolean };

    const invoice = await prisma.invoice.findFirst({ where: { id, deletedAt: null }, select: { id: true, companyId: true, status: true, invoiceDate: true, _count: { select: { paymentAllocations: true } } } });
    if (!invoice || !access || !(await userHasCompanyAccess(prisma, access.userId, invoice.companyId))) return refuse("Invoice not found", 404);

    if (undo) {
      if (invoice._count.paymentAllocations > 0) return refuse("A payment has already been recorded, so the confirmation can no longer be taken back.");
      await prisma.invoice.update({ where: { id }, data: { validatedByName: null, validatedAt: null } });
      return NextResponse.json({ ok: true });
    }

    if (!["sent", "partial_paid", "overdue"].includes(invoice.status)) return refuse("Mark the invoice as sent before recording the customer's confirmation.");
    const who = (name ?? "").trim();
    const on = date ? new Date(date) : null;
    if (!who) return refuse("Enter who confirmed the invoice at the customer.");
    if (!on || Number.isNaN(on.getTime())) return refuse("Enter the date the customer confirmed the invoice.");
    if (on.getTime() > Date.now() + 86_400_000) return refuse("The confirmation date cannot be in the future.");

    await prisma.invoice.update({ where: { id }, data: { validatedByName: who.slice(0, 120), validatedAt: on } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("POST /api/invoices/[id]/validate error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
