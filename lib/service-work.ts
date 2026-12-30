import type { Prisma, PrismaClient } from "@prisma/client";
import { serviceCheck } from "./stock-check";

type Db = Prisma.TransactionClient | PrismaClient;

export interface Handover {
  id: string;
  number: string;
  status: string;
}

/** The customer's instruction to start the work (SPMK), as typed on the order. */
export function spmkOf(body: { spmkNumber?: unknown; spmkDate?: unknown }) {
  const date = typeof body.spmkDate === "string" && body.spmkDate ? new Date(body.spmkDate) : null;
  return { spmkNumber: typeof body.spmkNumber === "string" ? body.spmkNumber.trim() || null : null, spmkDate: date && !Number.isNaN(date.getTime()) ? date : null };
}

/**
 * Orders under the current process that hold services only, each with its BASTP if there is one.
 * No goods leave for them, so the signed BASTP takes the place of the delivery order.
 */
export async function loadServiceWork(db: Db, soIds: string[]): Promise<Map<string, { handover: Handover | null }>> {
  if (!soIds.length) return new Map();
  const orders = await db.salesOrder.findMany({
    where: { id: { in: soIds }, flow: { not: null } },
    select: {
      id: true, companyId: true, items: { select: { partNumber: true } },
      handovers: { where: { deletedAt: null, status: { not: "cancelled" } }, select: { id: true, number: true, status: true }, take: 1 },
    },
  });
  if (!orders.length) return new Map();
  const isService = await serviceCheck(db, [...new Set(orders.map((o) => o.companyId))]);
  return new Map(orders
    .filter((o) => o.items.length > 0 && o.items.every((i) => isService(o.companyId, i.partNumber)))
    .map((o) => [o.id, { handover: o.handovers[0] ?? null }]));
}
