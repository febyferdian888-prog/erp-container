import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { formatMdaDeliveryNumber, nextDeliverySequence, withNextNumber } from "@/lib/document-number";
import { recalcSalesOrderStatus } from "@/lib/workflow";
import { deliveryLines, DeliveryLineError } from "@/lib/delivery-lines";
import { FLOW } from "@/lib/flow";
import { assertOpen, lockedResponse, moneyLock } from "@/lib/flow-gate";
import { guard } from "@/lib/rbac";

export async function GET(req: NextRequest) {
  try {
    { const denied = await guard(["sales", "warehouse"], "view"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      include: { memberships: true },
    });

    if (!user?.memberships.length) {
      return NextResponse.json({ error: "No company access" }, { status: 403 });
    }

    const companyIds = user.memberships.map((m: any) => m.companyId);

    const deliveries = await prisma.delivery.findMany({
      where: { companyId: { in: companyIds }, deletedAt: null },
      include: {
        customer: { select: { name: true } },
        salesOrder: { select: { soNumber: true, poNumber: true } },
      },
      orderBy: [{ deliveryDate: "desc" }, { deliveryNumber: "desc" }],
    });

    return NextResponse.json(deliveries);
  } catch (error) {
    console.error("GET /api/deliveries error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    { const denied = await guard(["warehouse"], "edit"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const {
      companyId,
      customerId,
      soId,
      warehouseId,
      invoiceId,
      deliveryDate,
      vehicleNumber,
      driverName,
      shippingAddress,
      shipmentByName,
      acknowledgedByName,
      notes,
      items,
    } = body;

    const membership = await prisma.userMembership.findFirst({
      where: { userId: session.user.id, companyId },
    }).catch(() => null);

    if (!membership) {
      return NextResponse.json({ error: "No access" }, { status: 403 });
    }

    if (!soId) {
      return NextResponse.json({ error: "Choose the Sales Order these goods are for." }, { status: 400 });
    }
    assertOpen(await moneyLock(prisma, soId));
    const delDate = new Date(deliveryDate);

    const delivery = await withNextNumber(() => prisma.$transaction(async (tx) => {
      const existingDeliveryNumbers = (
        await tx.delivery.findMany({ where: { companyId }, select: { deliveryNumber: true } })
      ).map((d) => d.deliveryNumber);
      const deliveryNumber = formatMdaDeliveryNumber(nextDeliverySequence(existingDeliveryNumbers), delDate);
      const checked = await deliveryLines(tx, { companyId, soId }, items);
      const created = await tx.delivery.create({
        data: {
          companyId,
          customerId,
          soId: soId || null,
          warehouseId: warehouseId || null,
          invoiceId: invoiceId || null,
          deliveryNumber,
          deliveryDate: new Date(deliveryDate),
          vehicleNumber,
          driverName,
          shippingAddress,
          shipmentByName,
          acknowledgedByName,
          notes,
          status: "draft",
          flow: FLOW,
          createdBy: session.user.email!,
          items: {
            create: checked,
          },
        },
        include: { customer: true, items: true },
      });
      await recalcSalesOrderStatus(tx, created.soId);
      return created;
    }, { timeout: 30000, maxWait: 10000 }));

    return NextResponse.json(delivery, { status: 201 });
  } catch (error) {
    const locked = lockedResponse(error);
    if (locked) return locked;
    if (error instanceof DeliveryLineError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("POST /api/deliveries error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
