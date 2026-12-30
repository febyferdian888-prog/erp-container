import type { Prisma, PrismaClient } from "@prisma/client";
import { ISSUED } from "./stock-check";
import { loadSoProgress } from "./so-progress";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Orders Procurement may still have to buy for. Orders marked "no purchase needed" never appear, and orders under the
 * current process appear once Warehouse has requested what is missing.
 */
export async function ordersToBuy(db: Db, companyIds: string[]): Promise<string[]> {
  const mine = { companyId: { in: companyIds }, deletedAt: null };
  const [open, billed] = await Promise.all([
    db.salesOrder.findMany({
      where: {
        ...mine,
        OR: [
          { flow: null, status: { in: ["draft", "confirmed"] }, procurementSkippedAt: null },
          { flow: { not: null }, status: { not: "cancelled" }, purchaseRequests: { some: { deletedAt: null, status: "approved" } } },
        ],
      },
      select: { id: true },
    }),
    // Invoiced before anything was bought or shipped: the invoice does not mean the goods are there.
    db.salesOrder.findMany({ where: { ...mine, flow: null, status: "invoiced", procurementSkippedAt: null, deliveries: { none: ISSUED } }, select: { id: true } }),
  ]);
  const progress = await loadSoProgress(db, billed.map((o) => o.id));
  return [...open, ...billed.filter((o) => ["needs_purchasing", "partial_purchasing"].includes(progress[o.id].key))].map((o) => o.id);
}
