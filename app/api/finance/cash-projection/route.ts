import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { guard } from "@/lib/rbac";
import { isPast, todayInJakarta } from "@/lib/due";
import { computeInvoiceMoney } from "@/lib/invoice-money";

const CASH_ACCOUNT_CODES = ["1000", "1100"]; // Kas, Bank (per company chart of accounts)
const WEEKS = 13;
const DELAY_DAYS = 14; // "keterlambatan penerimaan" scenario: receipts pushed back this many days

const daysAfter = (d: Date, days: number) => new Date(d.getTime() + days * 86_400_000);
/** Stored dates are midnight UTC, so weeks are counted in UTC too. */
const mondayOf = (d: Date) => daysAfter(d, -((d.getUTCDay() + 6) % 7));

/**
 * Kas/bank projection over 13 weeks (Tahap 2B). Every figure is either:
 * - real (opening balance, from posted journal lines), or
 * - derived from a real outstanding document (AR/AP balance from
 *   computeInvoiceMoney / bill balance), placed in the week its own dueDate
 *   falls into, or
 * - explicitly labeled as not covered (payroll, recurring operating cost —
 *   this system has no schedule for either, so they are never estimated).
 * AP only counts each Bill's remaining balance, never the originating PO
 * value too — POs with no bill yet are reported separately, out of the
 * weekly total, so nothing is counted twice as it moves PO -> Bill -> Payment.
 */
export async function GET(req: NextRequest) {
  try {
    { const denied = await guard(["finance"], "view"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      include: { memberships: { where: { isActive: true }, include: { company: true } } },
    });
    if (!user?.memberships.length) return NextResponse.json({ error: "No company access" }, { status: 403 });

    const accessibleCompanies = user.memberships.filter((m) => !m.company.deletedAt).map((m) => m.company);
    const requested = req.nextUrl.searchParams.get("companyId");
    const company = accessibleCompanies.find((c) => c.id === requested) ?? accessibleCompanies[0];
    if (!company) return NextResponse.json({ error: "No company access" }, { status: 403 });

    const now = new Date();
    const today = new Date(todayInJakarta(now));
    const weekStarts = Array.from({ length: WEEKS }, (_, i) => daysAfter(mondayOf(today), i * 7));
    const horizonEnd = daysAfter(mondayOf(today), WEEKS * 7);

    // Week a due date falls in: overdue money counts in the current week, and null means after the last week.
    const weekIndexFor = (date: Date, delayDays = 0) => {
      const d = daysAfter(date, delayDays);
      if (d >= horizonEnd) return null;
      return Math.max(weekStarts.findLastIndex((start) => d >= start), 0);
    };

    const [cashLines, invoices, bills, unbilledPOs] = await Promise.all([
      prisma.journalLine.findMany({
        where: {
          journalEntry: { companyId: company.id, status: "posted", entryDate: { lt: horizonEnd } },
          accountCode: { in: CASH_ACCOUNT_CODES },
        },
        select: { debitAmount: true, creditAmount: true, journalEntry: { select: { entryDate: true } } },
      }),
      // Draft excluded: no journal entry exists for a draft invoice/bill
      // (lib/accounting.ts), so it is not a booked, collectible/payable amount —
      // projecting cash against it would count money that was never committed
      // (Tahap 5 audit).
      prisma.invoice.findMany({
        where: { companyId: company.id, deletedAt: null, status: { notIn: ["cancelled", "draft"] } },
        select: {
          id: true, invoiceNumber: true, invoiceDate: true, dueDate: true, grandTotal: true, paidAmount: true, pphAmount: true, status: true, customer: { select: { name: true } },
          followUps: { where: { type: "payment_promise" }, orderBy: { createdAt: "desc" }, take: 1, select: { promiseDate: true, promiseAmount: true } },
        },
      }),
      prisma.bill.findMany({
        where: { companyId: company.id, deletedAt: null, status: { notIn: ["cancelled", "draft"] } },
        select: { id: true, billNumber: true, billDate: true, dueDate: true, grandTotal: true, paidAmount: true, pphAmount: true, status: true, supplier: { select: { name: true } } },
      }),
      prisma.purchaseOrder.findMany({
        where: { companyId: company.id, deletedAt: null, status: { notIn: ["cancelled", "invoiced"] }, bills: { none: {} } },
        select: { id: true, poNumber: true, status: true, items: { select: { subtotal: true } } },
      }),
    ]);

    // Opening balance: everything booked on Kas and Bank up to and including today.
    const asOfNow = cashLines.filter((l) => l.journalEntry.entryDate < daysAfter(today, 1));
    const openingBalance = asOfNow.reduce((s, l) => s + Number(l.debitAmount) - Number(l.creditAmount), 0);

    const weeks = weekStarts.map((weekStart) => ({ weekStart, weekEnd: daysAfter(weekStart, 7), receiptsBase: 0, receiptsDelayed: 0, payments: 0 }));

    // Overdue money without a logged payment promise is a guess, so it is also reported on its own.
    let unconfirmedOverdueValue = 0;
    let unconfirmedOverdueCount = 0;
    const later = { receipts: 0, receiptCount: 0, payments: 0, paymentCount: 0 };
    const receiptSources: { id: string; invoiceNumber: string; customer: string; dueDate: Date; amount: number; weekBase: number; isOverdue: boolean; hasPaymentPromise: boolean }[] = [];
    for (const inv of invoices) {
      const money = computeInvoiceMoney(inv, now);
      if (money.paymentState !== "unpaid" && money.paymentState !== "partial") continue;
      const dueDate = inv.dueDate ?? daysAfter(inv.invoiceDate, 30);
      const wBase = weekIndexFor(dueDate, 0);
      const wDelayed = weekIndexFor(dueDate, DELAY_DAYS);
      if (wDelayed !== null) weeks[wDelayed].receiptsDelayed += money.balanceDue;
      if (wBase === null) {
        later.receipts += money.balanceDue;
        later.receiptCount++;
        continue;
      }
      weeks[wBase].receiptsBase += money.balanceDue;
      const isOverdue = isPast(dueDate, now);
      const hasPaymentPromise = inv.followUps.length > 0;
      if (isOverdue && !hasPaymentPromise) {
        unconfirmedOverdueValue += money.balanceDue;
        unconfirmedOverdueCount++;
      }
      receiptSources.push({ id: inv.id, invoiceNumber: inv.invoiceNumber, customer: inv.customer.name, dueDate, amount: money.balanceDue, weekBase: wBase, isOverdue, hasPaymentPromise });
    }

    const paymentSources: { id: string; billNumber: string; supplier: string; dueDate: Date; amount: number; week: number }[] = [];
    for (const bill of bills) {
      const money = computeInvoiceMoney(bill, now);
      if (money.paymentState !== "unpaid" && money.paymentState !== "partial") continue;
      const dueDate = bill.dueDate ?? daysAfter(bill.billDate, 30);
      const w = weekIndexFor(dueDate, 0);
      if (w === null) {
        later.payments += money.balanceDue;
        later.paymentCount++;
        continue;
      }
      weeks[w].payments += money.balanceDue;
      paymentSources.push({ id: bill.id, billNumber: bill.billNumber, supplier: bill.supplier.name, dueDate, amount: money.balanceDue, week: w });
    }

    let runningBase = openingBalance;
    let runningDelayed = openingBalance;
    const weekRows = weeks.map((w) => {
      runningBase += w.receiptsBase - w.payments;
      runningDelayed += w.receiptsDelayed - w.payments;
      return {
        weekStart: w.weekStart,
        weekEnd: w.weekEnd,
        receiptsBase: w.receiptsBase,
        receiptsDelayed: w.receiptsDelayed,
        payments: w.payments,
        endingBalanceBase: runningBase,
        endingBalanceDelayed: runningDelayed,
        isShortfallBase: runningBase < 0,
        isShortfallDelayed: runningDelayed < 0,
      };
    });

    const orderValue = (items: { subtotal: unknown }[]) => items.reduce((s, i) => s + Number(i.subtotal || 0), 0);
    // A draft PO is not yet a real commitment (no vendor has confirmed anything
    // against it); only sent/confirmed/partial_received/received POs are actual
    // procurement commitments awaiting a bill (Tahap 5 audit — a Rp422jt draft
    // PO was previously shown as if it were as certain as a received one).
    const committedPOs = unbilledPOs.filter((po) => po.status !== "draft");
    const draftPOs = unbilledPOs.filter((po) => po.status === "draft");
    const poCommitmentNotBilled = committedPOs.reduce((s, po) => s + orderValue(po.items), 0);
    const poDraftNotCommitted = draftPOs.reduce((s, po) => s + orderValue(po.items), 0);

    return NextResponse.json({
      company: { id: company.id, name: company.name },
      companies: accessibleCompanies.map((c) => ({ id: c.id, name: c.name })),
      asOf: now,
      openingBalance,
      delayDays: DELAY_DAYS,
      weeks: weekRows,
      later,
      unscheduled: {
        poCommitmentNotBilled,
        poCount: committedPOs.length,
        // Separate, deliberately NOT summed into poCommitmentNotBilled: draft POs
        // are not a definite obligation and must not be presented as one.
        poDraftNotCommitted,
        poDraftCount: draftPOs.length,
      },
      unconfirmedOverdue: { value: unconfirmedOverdueValue, count: unconfirmedOverdueCount },
      sources: { receipts: receiptSources, payments: paymentSources },
    });
  } catch (error) {
    console.error("GET /api/finance/cash-projection error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
