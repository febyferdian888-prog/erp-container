import type { Prisma, PrismaClient } from "@prisma/client";
import { NextResponse } from "next/server";
import { RULES, type Lock, type RuleKey } from "./flow";
import type { InvoiceKind } from "./billing";
import { loadBilling } from "./order-billing";
import { loadServiceWork } from "./service-work";
import { ISSUED, loadOrderStock } from "./stock-check";
import { counted, jumlah } from "./format";

type Db = Prisma.TransactionClient | PrismaClient;

export class StageLockedError extends Error {
  constructor(public lock: Lock) {
    super(lock.message);
  }
}

/** The answer every route gives when a step is still closed; the page offers the exception from it. */
export const lockedResponse = (error: unknown) =>
  error instanceof StageLockedError ? NextResponse.json({ error: error.message, lock: error.lock }, { status: 409 }) : null;

const lock = (rule: RuleKey, id: string, message: string): Lock => ({ rule, type: RULES[rule].type, id, message });

async function excepted(db: Db, l: Lock | null) {
  if (!l) return null;
  const pass = await db.stageException.findUnique({ where: { referenceType_referenceId_rule: { referenceType: l.type, referenceId: l.id, rule: l.rule } }, select: { id: true } });
  return pass ? null : l;
}

/** Customer PO comes after a quotation, so an order names the quotation it accepts. */
export async function orderLock(db: Db, so: { id: string; flow: number | null; quotationId: string | null }) {
  if (so.flow === null || so.quotationId) return null;
  return excepted(db, lock("order.quotation", so.id, "This Sales Order has no quotation. Link the quotation the customer accepted before confirming it."));
}

/** Warehouse asks first: a PO is raised from a Purchase Request. */
export async function purchaseLock(db: Db, po: { id: string; flow: number | null; prId: string | null }) {
  if (po.flow === null || po.prId) return null;
  return excepted(db, lock("po.request", po.id, "This PO has no Purchase Request. Warehouse raises the request first, then the PO is created from it."));
}

/** An order is invoiced once the customer has signed for everything on it, unless it is billed ahead. */
export async function invoicingLock(db: Db, soId: string | null | undefined, kind: InvoiceKind) {
  if (!soId || kind === "dp" || kind === "term") return null;
  const so = await db.salesOrder.findUnique({ where: { id: soId }, select: { billing: true } });
  return so?.billing === "cbd" ? null : signedLock(db, soId);
}

/** Everything on the order is with the customer, and signed for: goods on delivery orders, services on a BASTP. */
export async function signedLock(db: Db, soId: string) {
  const so = await db.salesOrder.findUnique({ where: { id: soId }, select: { id: true, flow: true, items: { select: { quantity: true } } } });
  if (!so || so.flow === null) return null;
  const work = (await loadServiceWork(db, [soId])).get(soId);
  if (work) {
    if (work.handover?.status === "signed") return null;
    return excepted(db, lock("order.delivery", soId, work.handover
      ? `The customer has not signed BASTP ${work.handover.number} yet. Record who signed it first, then make the invoice.`
      : "This order holds services only, so there is no delivery order. The invoice follows once the customer has signed the BASTP."));
  }
  const open = await db.delivery.findMany({ where: { soId, deletedAt: null, status: { notIn: ["cancelled", "accepted"] } }, select: { deliveryNumber: true }, orderBy: { deliveryNumber: "asc" } });
  const sent = await db.deliveryItem.aggregate({ _sum: { quantity: true }, where: { delivery: { ...ISSUED, soId } } });
  const left = so.items.reduce((sum, i) => sum + Number(i.quantity), 0) - Number(sent._sum.quantity ?? 0);
  if (!open.length && left <= 0) return null;
  const message = left > 0
    ? `${counted(left, "unit")} of this order ${left === 1 ? "has" : "have"} not been delivered yet. The invoice follows once the customer has signed for all goods.`
    : `The customer has not signed ${open.map((d) => d.deliveryNumber).join(", ")} yet. Record who received the goods first.`;
  return excepted(db, lock("order.delivery", soId, message));
}

/** The receivable is real once the customer agrees the invoice is correct. */
export async function paymentLock(db: Db, invoice: { id: string; flow: number | null; invoiceNumber: string; validatedAt: Date | null }) {
  if (invoice.flow === null || invoice.validatedAt) return null;
  return excepted(db, lock("invoice.validation", invoice.id, `The customer has not confirmed invoice ${invoice.invoiceNumber} yet. Record the confirmation on the invoice before the payment.`));
}

export const assertOpen = (l: Lock | null) => {
  if (l) throw new StageLockedError(l);
};

/** Goods leave the warehouse only when they are there: on the shelf, or received for this order. */
export async function goodsLock(db: Db, delivery: { soId: string | null; companyId: string }, items: { soItemId: string | null; quantity: unknown }[]) {
  if (!delivery.soId) return null;
  const stock = (await loadOrderStock(db, delivery.companyId, [delivery.soId]))[delivery.soId];
  if (!stock || stock.waived) return null;
  const short = stock.lines.flatMap((line) => {
    const need = items.filter((i) => i.soItemId === line.id).reduce((sum, i) => sum + Number(i.quantity), 0);
    return need > line.ready ? [`${line.partNumber || line.description}: ${jumlah(line.ready)} ready, ${jumlah(need)} needed`] : [];
  });
  if (!short.length) return null;
  return lock("order.goods", delivery.soId, `The goods are not in the warehouse yet. ${short.slice(0, 3).join(". ")}${short.length > 3 ? `. And ${short.length - 3} more` : ""}.`);
}

/** Goods billed ahead leave once the customer has paid the invoice, or the down payment. */
export async function moneyLock(db: Db, soId: string | null) {
  const hold = soId ? (await loadBilling(db, [soId]))[soId]?.hold : null;
  return hold ? lock("order.payment", soId!, hold.message) : null;
}

/** The same check for everything an order still has to deliver. */
export async function stockLock(db: Db, so: { id: string; companyId: string }) {
  const stock = (await loadOrderStock(db, so.companyId, [so.id]))[so.id];
  if (!stock || stock.waived) return null;
  const short = stock.lines.filter((l) => l.quantity - l.issued > l.ready);
  if (!short.length) return null;
  return lock("order.goods", so.id, `${counted(short.length, "item")} of this order ${short.length === 1 ? "is" : "are"} not in the warehouse yet.`);
}
