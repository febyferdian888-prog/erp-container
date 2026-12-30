import type { Prisma, PrismaClient } from "@prisma/client";

type Db = Prisma.TransactionClient | PrismaClient;

/** The Purchase Request behind a set of order lines, so a PO raised from the order still names it. */
export async function requestFor(db: Db, companyId: string, soItemIds: (string | null | undefined)[]) {
  const ids = [...new Set(soItemIds.filter((v): v is string => !!v))];
  if (!ids.length) return null;
  const line = await db.purchaseRequestItem.findFirst({
    where: { soItemId: { in: ids }, purchaseRequest: { companyId, deletedAt: null, status: { in: ["approved", "converted_to_po"] } } },
    select: { prId: true },
    orderBy: { createdAt: "desc" },
  });
  return line?.prId ?? null;
}

/** A request is done once every line on it is on a PO; until then the rest stays on Purchasing's list. */
export async function settleRequest(tx: Db, prId: string | null) {
  if (!prId) return;
  const pr = await tx.purchaseRequest.findUnique({ where: { id: prId }, select: { status: true, items: { select: { soItemId: true, quantity: true } } } });
  if (!pr || !["approved", "converted_to_po"].includes(pr.status)) return;
  const lines = pr.items.filter((i) => i.soItemId);
  const bought = await tx.purchaseOrderItem.groupBy({
    by: ["soItemId"],
    _sum: { quantity: true },
    where: { soItemId: { in: lines.map((l) => l.soItemId!) }, purchaseOrder: { deletedAt: null, status: { not: "cancelled" } } },
  });
  const orders = await tx.purchaseOrder.count({ where: { prId, deletedAt: null, status: { not: "cancelled" } } });
  const done = orders > 0 && lines.every((l) => Number(bought.find((b) => b.soItemId === l.soItemId)?._sum.quantity ?? 0) >= Number(l.quantity));
  const status = done ? "converted_to_po" : "approved";
  if (status !== pr.status) await tx.purchaseRequest.update({ where: { id: prId }, data: { status } });
}
