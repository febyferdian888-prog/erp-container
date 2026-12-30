import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { can } from "@/lib/rbac-shared";
import { getAccess } from "@/lib/rbac";
import { userHasCompanyAccess } from "@/lib/company-access";
import { applyDeliveryStock, recalcSalesOrderStatus, reverseDeliveryStock, StockShortError } from "@/lib/workflow";
import { billed } from "@/lib/order-billing";
import { assertOpen, goodsLock, lockedResponse, moneyLock } from "@/lib/flow-gate";

const refuse = (error: string, status = 400) => NextResponse.json({ error }, { status });

const MOVED = "This delivery order has already moved to another stage. Reload the page.";
class MovedError extends Error {}

/** From each stage, where a delivery order may go next. */
const MOVES: Record<string, string[]> = {
  draft: ["in_transit", "cancelled"],
  in_transit: ["delivered", "accepted", "draft", "cancelled"],
  delivered: ["accepted", "in_transit", "cancelled"],
  accepted: ["delivered"],
  cancelled: ["draft"],
};

/**
 * Goods issue by Warehouse, then arrival and the customer's signature, which Sales may record too.
 * Stock goes down when the goods leave, not when the delivery order is written.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await getAccess();
    if (!access) return refuse("Unauthorized", 401);
    const { id } = await params;
    const { to, receivedByName, receivedAt } = (await req.json()) as { to?: string; receivedByName?: string; receivedAt?: string };

    const delivery = await prisma.delivery.findFirst({ where: { id, deletedAt: null }, include: { items: true } });
    if (!delivery || !(await userHasCompanyAccess(prisma, access.userId, delivery.companyId))) return refuse("Delivery not found", 404);
    if (delivery.flow === null) return refuse("This delivery order is from before the current process. Change its stage on its own page.");

    const signing = to === "delivered" || to === "accepted";
    if (!can(access.perms, signing ? ["warehouse", "sales"] : ["warehouse"], "edit")) return refuse("Your role may not change this data", 403);
    if (!to || !MOVES[delivery.status]?.includes(to)) return refuse(MOVED);

    const undo = to === "cancelled" || to === "draft" || (to === "delivered" && delivery.status === "accepted") || (to === "in_transit" && delivery.status === "delivered");
    if (undo && (await billed(prisma, delivery.soId))) return refuse("This order has already been invoiced, so its delivery order can no longer be taken back.");

    const issuing = delivery.status === "draft" && to === "in_transit";
    if (issuing && !delivery.warehouseId) return refuse("Choose the warehouse the goods leave from, then save.");

    const signer = (receivedByName ?? delivery.receivedByName ?? "").trim();
    const signedOn = receivedAt ? new Date(receivedAt) : delivery.receivedAt;
    if (to === "accepted") {
      if (!signer) return refuse("Enter who received the goods at the customer.");
      if (!signedOn || Number.isNaN(signedOn.getTime())) return refuse("Enter the date the customer signed the delivery order.");
      if (signedOn.getTime() > Date.now() + 86_400_000) return refuse("The date the customer signed cannot be in the future.");
    }

    await prisma.$transaction(async (tx) => {
      // Two clicks at the same moment must not take the goods out of stock twice.
      const [now] = await tx.$queryRaw<{ status: string }[]>`SELECT "status" FROM "deliveries" WHERE "id" = ${id} FOR UPDATE`;
      if (now?.status !== delivery.status) throw new MovedError();
      if (issuing) {
        assertOpen(await moneyLock(tx, delivery.soId));
        assertOpen(await goodsLock(tx, delivery, delivery.items));
        const waiver = delivery.soId
          ? await tx.salesOrder.findFirst({ where: { id: delivery.soId }, select: { projectId: true } })
          : null;
        const waived = !!waiver?.projectId || !!(await tx.stageException.findFirst({ where: { referenceId: delivery.soId ?? "", rule: "order.goods" }, select: { id: true } }));
        await applyDeliveryStock(tx, delivery, delivery.items, access.email, waived);
      }
      if (to === "draft" || to === "cancelled") await reverseDeliveryStock(tx, id);
      await tx.delivery.update({
        where: { id },
        data: {
          status: to,
          ...(issuing ? { issuedBy: access.name || access.email, issuedAt: new Date() } : {}),
          ...(to === "draft" ? { issuedBy: null, issuedAt: null } : {}),
          ...(to === "accepted" ? { receivedByName: signer, receivedAt: signedOn } : {}),
          ...(undo ? { receivedAt: null } : {}),
        },
      });
      await recalcSalesOrderStatus(tx, delivery.soId);
    }, { timeout: 30000, maxWait: 10000 });

    return NextResponse.json({ ok: true });
  } catch (error) {
    const locked = lockedResponse(error);
    if (locked) return locked;
    if (error instanceof StockShortError) return refuse(error.message);
    if (error instanceof MovedError) return refuse(MOVED);
    console.error("POST /api/deliveries/[id]/move error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
