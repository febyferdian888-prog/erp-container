import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { applyDeliveryStock, reverseDeliveryStock, recalcSalesOrderStatus, StockShortError } from "@/lib/workflow";
import { guard } from "@/lib/rbac";
import { deliveryLines, DeliveryLineError } from "@/lib/delivery-lines";
import { billed } from "@/lib/order-billing";
import type { Delivery } from "@prisma/client";
import { itemsMissing } from "@/lib/items-sent";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    { const denied = await guard(["sales", "warehouse"], "view"); if (denied) return denied; }
    const { id } = await params;
    const delivery = await prisma.delivery.findUnique({
      where: { id },
      include: {
        customer: true,
        salesOrder: { select: { id: true, soNumber: true, poNumber: true, billing: true } },
        warehouse: { select: { name: true } },
        items: { orderBy: { lineNumber: "asc" } },
      },
    });

    if (!delivery) {
      return NextResponse.json({ error: "Delivery not found" }, { status: 404 });
    }

    return NextResponse.json(delivery);
  } catch (error) {
    console.error("GET /api/deliveries/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * Details of a delivery order under the current process. Its stage moves through the
 * /move route; once the goods have left, what was shipped and from where is fixed.
 */
async function saveCurrent(delivery: Delivery, body: Record<string, any>) {
  const open = delivery.status === "draft";
  const soId: string | null = open ? body.soId || delivery.soId : delivery.soId;
  const lines = open && soId ? await deliveryLines(prisma, { id: delivery.id, companyId: delivery.companyId, soId }, body.items) : null;
  const updated = await prisma.$transaction(async (tx) => {
    if (lines) await tx.deliveryItem.deleteMany({ where: { deliveryId: delivery.id } });
    return tx.delivery.update({
      where: { id: delivery.id },
      data: {
        ...(open ? { warehouseId: body.warehouseId || null, soId } : {}),
        deliveryDate: body.deliveryDate ? new Date(body.deliveryDate) : undefined,
        vehicleNumber: body.vehicleNumber,
        driverName: body.driverName,
        shippingAddress: body.shippingAddress,
        shipmentByName: body.shipmentByName,
        acknowledgedByName: body.acknowledgedByName,
        notes: body.notes,
        ...(lines ? { items: { create: lines } } : {}),
      },
      include: { customer: true, items: true },
    });
  }, { timeout: 30000, maxWait: 10000 });
  return NextResponse.json(updated);
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    { const denied = await guard(["warehouse"], "edit"); if (denied) return denied; }
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const delivery = await prisma.delivery.findUnique({ where: { id } });
    if (!delivery) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const membership = await prisma.userMembership.findFirst({
      where: { userId: session.user.id, companyId: delivery.companyId },
    });
    if (!membership) {
      return NextResponse.json({ error: "No access" }, { status: 403 });
    }

    const body = await req.json();
    { const refused = itemsMissing(body); if (refused) return refused; }
    if (delivery.flow !== null) return await saveCurrent(delivery, body);
    const { items, deliveryDate, invoiceId, warehouseId, ...rest } = body;

    const updated = await prisma.$transaction(async (tx) => {
      await reverseDeliveryStock(tx, id);
      await tx.deliveryItem.deleteMany({ where: { deliveryId: id } });

      const result = await tx.delivery.update({
        where: { id },
        data: {
          ...rest,
          invoiceId: invoiceId || null,
          warehouseId: warehouseId || null,
          deliveryDate: deliveryDate ? new Date(deliveryDate) : undefined,
          items: {
            create: (items || []).map((item: any, index: number) => ({
              lineNumber: item.lineNumber ?? index + 1,
              partNumber: item.partNumber,
              description: item.description,
              quantity: item.quantity,
              unit: item.unit,
              notes: item.notes,
            })),
          },
        },
        include: { customer: true, items: true },
      });

      if (result.status !== "cancelled") {
        await applyDeliveryStock(tx, result, result.items, session.user.email!);
      }
      await recalcSalesOrderStatus(tx, delivery.soId);
      await recalcSalesOrderStatus(tx, result.soId);
      return result;
    }, { timeout: 30000, maxWait: 10000 });

    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof StockShortError || error instanceof DeliveryLineError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("PUT /api/deliveries/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    { const denied = await guard(["warehouse"], "edit"); if (denied) return denied; }
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const delivery = await prisma.delivery.findUnique({ where: { id } });
    if (!delivery) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const membership = await prisma.userMembership.findFirst({
      where: { userId: session.user.id, companyId: delivery.companyId },
    });
    if (!membership) {
      return NextResponse.json({ error: "No access" }, { status: 403 });
    }

    if (delivery.flow !== null && delivery.status !== "cancelled" && (await billed(prisma, delivery.soId))) {
      return NextResponse.json({ error: "This order has already been invoiced, so its delivery order can no longer be deleted." }, { status: 400 });
    }

    await prisma.$transaction(async (tx) => {
      await reverseDeliveryStock(tx, id);
      await tx.delivery.update({ where: { id }, data: { deletedAt: new Date() } });
      await recalcSalesOrderStatus(tx, delivery.soId);
    }, { timeout: 30000, maxWait: 10000 });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/deliveries/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
