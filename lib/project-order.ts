import type { PrismaClient } from "@prisma/client";

/** Ties a project to the sales order it fulfils, together with the vendor POs of that order. */
export async function linkProjectOrder(db: PrismaClient, projectId: string, soId: string | null) {
  const now = await db.salesOrder.findUnique({ where: { projectId }, select: { id: true } });
  if ((now?.id ?? null) === soId) return;
  await db.$transaction([
    ...(now ? [
      db.salesOrder.update({ where: { id: now.id }, data: { projectId: null } }),
      db.purchaseOrder.updateMany({ where: { soId: now.id, projectId }, data: { projectId: null } }),
    ] : []),
    ...(soId ? [
      db.salesOrder.update({ where: { id: soId }, data: { projectId } }),
      db.purchaseOrder.updateMany({ where: { soId, projectId: null }, data: { projectId } }),
    ] : []),
  ]);
}
