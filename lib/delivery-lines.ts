import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "./db";
import { jumlah } from "./format";

type Db = Prisma.TransactionClient | PrismaClient;

export class DeliveryLineError extends Error {}

interface Typed {
  soItemId?: string | null;
  partNumber?: string | null;
  description?: string;
  quantity?: unknown;
  unit?: string | null;
  notes?: string | null;
}

/**
 * Lines of a delivery order, tied to the Sales Order lines they fulfil. An order may be
 * delivered in parts, but never for more than was ordered.
 */
export async function deliveryLines(db: Db, delivery: { id?: string; companyId: string; soId: string }, typed: Typed[] | undefined) {
  const so = await db.salesOrder.findFirst({
    where: { id: delivery.soId, companyId: delivery.companyId, deletedAt: null },
    select: { status: true, soNumber: true, flow: true, items: { select: { id: true, partNumber: true, description: true, quantity: true } } },
  });
  if (!so || so.status === "cancelled") throw new DeliveryLineError("This Sales Order was cancelled or deleted.");
  if (so.flow !== null && so.status === "draft") throw new DeliveryLineError(`Sales Order ${so.soNumber} is still a draft. Sales confirms it first.`);

  const lines = (typed ?? []).filter((l) => Number(l.quantity) > 0);
  if (!lines.length) throw new DeliveryLineError("Enter the quantity of at least one item.");

  // Drafts count too, so two people cannot promise the same goods twice.
  const others = await db.deliveryItem.findMany({
    where: { delivery: { soId: delivery.soId, deletedAt: null, status: { not: "cancelled" }, ...(delivery.id ? { id: { not: delivery.id } } : {}) } },
    select: { soItemId: true, partNumber: true, description: true, quantity: true },
  });
  const same = (a: string | null | undefined, b: string | null | undefined) => (a || "").trim().toUpperCase() === (b || "").trim().toUpperCase();
  const lineOf = (l: Typed) =>
    so.items.find((i) => i.id === l.soItemId)
    ?? so.items.find((i) => same(i.partNumber, l.partNumber) && same(i.description, l.description));

  const used = new Map<string, number>();
  for (const o of others) {
    const line = lineOf(o as Typed);
    if (line) used.set(line.id, (used.get(line.id) ?? 0) + Number(o.quantity));
  }

  return lines.map((l, index) => {
    const line = lineOf(l);
    if (!line) throw new DeliveryLineError(`"${l.description || l.partNumber || `Line ${index + 1}`}" is not on Sales Order ${so.soNumber}.`);
    const quantity = Number(l.quantity);
    const total = (used.get(line.id) ?? 0) + quantity;
    if (total > Number(line.quantity) + 0.0001) {
      const left = Math.max(0, Number(line.quantity) - (used.get(line.id) ?? 0));
      throw new DeliveryLineError(`"${line.description}": only ${jumlah(left)} left to deliver, ${jumlah(quantity)} entered.`);
    }
    used.set(line.id, total);
    return { lineNumber: index + 1, soItemId: line.id, partNumber: l.partNumber || line.partNumber, description: l.description || line.description, quantity, unit: l.unit ?? null, notes: l.notes ?? null };
  });
}


/** An order with a live invoice: its delivery orders are evidence and stay as they are. */
export const billed = async (soId: string | null) =>
  !!soId && (await prisma.invoice.count({ where: { soId, deletedAt: null, status: { not: "cancelled" } } })) > 0;
