import type { Prisma } from "@prisma/client";
import { tanggal } from "./format";
import { loadServiceWork } from "./service-work";

/** Something the person filling in a BASTP can put right. */
export class HandoverError extends Error {}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** What a person types on a BASTP, checked. */
export function handoverInput(body: Record<string, unknown>, order: { spmkDate: Date | null }) {
  const date = new Date(text(body.handoverDate));
  if (Number.isNaN(date.getTime())) throw new HandoverError("Enter the date of the BASTP.");
  if (order.spmkDate && date < order.spmkDate) throw new HandoverError(`The SPMK of this order is dated ${tanggal(order.spmkDate)}, so the BASTP cannot be earlier.`);
  const place = text(body.place);
  if (!place) throw new HandoverError("Enter where the BASTP is signed.");
  const works = text(body.works).split(/\r?\n/).map((w) => w.trim()).filter(Boolean).join("\n");
  if (!works) throw new HandoverError("Enter the work that is handed over.");
  return {
    handoverDate: date, place, works,
    handedByName: text(body.handedByName) || null, handedByTitle: text(body.handedByTitle) || null,
    receivedByName: text(body.receivedByName) || null, receivedByTitle: text(body.receivedByTitle) || null,
    notes: text(body.notes) || null,
  };
}

/** One BASTP hands over all the work of an order, so a second one waits until the first is cancelled. */
export async function checkOrder(tx: Prisma.TransactionClient, companyId: string, soId: string, except?: string) {
  // Two people saving at the same moment take turns here.
  await tx.$queryRaw`SELECT "id" FROM "sales_orders" WHERE "id" = ${soId} FOR UPDATE`;
  const so = await tx.salesOrder.findFirst({ where: { id: soId, companyId, deletedAt: null }, select: { soNumber: true, status: true, spmkDate: true } });
  if (!so || so.status === "cancelled") throw new HandoverError("This Sales Order was cancelled or deleted.");
  if (so.status === "draft") throw new HandoverError(`Sales Order ${so.soNumber} is still a draft. Confirm it first.`);
  const work = (await loadServiceWork(tx, [soId])).get(soId);
  if (!work) throw new HandoverError(`Sales Order ${so.soNumber} is not an order of services only. Its goods go to the customer with a delivery order.`);
  if (work.handover && work.handover.id !== except) throw new HandoverError(`Sales Order ${so.soNumber} already has BASTP ${work.handover.number}.`);
  return so;
}
