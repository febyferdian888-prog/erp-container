import type { Prisma, PrismaClient } from "@prisma/client";
import { billedOf, isAdvance } from "./billing";

type Db = Prisma.TransactionClient | PrismaClient;

export interface OrderBilling {
  total: number;
  billed: number;
  left: number;
  /** Nothing more has to be invoiced. */
  closed: boolean;
  hasDp: boolean;
  /** Goods stay in the warehouse until this is paid; empty once it is, or when an exception was allowed. */
  hold: { what: "invoice" | "down payment"; message: string } | null;
}

/** What is invoiced per order, and whether the goods still wait for the customer's money. */
export async function loadBilling(db: Db, soIds: string[]): Promise<Record<string, OrderBilling>> {
  if (!soIds.length) return {};
  const [orders, passes] = await Promise.all([
    db.salesOrder.findMany({
      where: { id: { in: soIds } },
      select: {
        id: true, soNumber: true, flow: true, billing: true, dpPercent: true, items: { select: { subtotal: true } },
        invoices: { where: { deletedAt: null, status: { not: "cancelled" } }, select: { id: true, invoiceNumber: true, kind: true, status: true, totalAmount: true, grandTotal: true, paidAmount: true } },
      },
    }),
    db.stageException.findMany({ where: { referenceType: "SalesOrder", referenceId: { in: soIds }, rule: "order.payment" }, select: { referenceId: true } }),
  ]);
  const passed = new Set(passes.map((p) => p.referenceId));
  return Object.fromEntries(orders.map((o) => {
    const wait = o.flow === null || passed.has(o.id) ? null : o.billing === "cbd" ? "invoice" as const : o.billing === "staged" && Number(o.dpPercent ?? 0) > 0 ? "down payment" as const : null;
    const bill = wait && o.invoices.find((i) => (wait === "invoice" ? true : i.kind === "dp"));
    const left = bill ? Number(bill.grandTotal) - Number(bill.paidAmount) : 0;
    const paid = !!bill && bill.status !== "draft" && left <= 0.5;
    const why = !bill ? `has no ${wait === "invoice" ? "invoice" : "down payment invoice"} yet` : bill.status === "draft" ? `has ${wait} ${bill.invoiceNumber} still in draft` : `has not been paid: ${wait} ${bill.invoiceNumber} is open`;
    return [o.id, {
      ...billedOf(o.billing, o.items, o.invoices),
      hasDp: o.invoices.some((i) => i.kind === "dp"),
      hold: wait && !paid ? { what: wait, message: `${o.soNumber} ${why}. The goods leave after the customer has paid ${wait === "invoice" ? "in full" : "the down payment"}.` } : null,
    }];
  }));
}

/** An order whose delivery orders are evidence for an invoice, so they stay as they are. */
export async function billed(db: Db, soId: string | null) {
  if (!soId) return false;
  const so = await db.salesOrder.findUnique({ where: { id: soId }, select: { billing: true } });
  // An invoice made ahead of the goods says nothing about their delivery.
  return (await db.invoice.count({ where: { soId, deletedAt: null, status: { not: "cancelled" }, ...(so && isAdvance(so.billing) ? { kind: "final" } : {}) } })) > 0;
}
