import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { guard, canSeeSalesPrices } from "@/lib/rbac";
import { loadSoProgress } from "@/lib/so-progress";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    { const denied = await guard("any", "view"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const salesOrder = await prisma.salesOrder.findUnique({
      where: { id },
      include: {
        customer: true,
        quotation: { select: { id: true, number: true } },
        items: { orderBy: { lineNumber: "asc" } },
        deliveries: { where: { deletedAt: null }, select: { id: true, deliveryNumber: true, status: true } },
        invoices: { where: { deletedAt: null }, select: { id: true, invoiceNumber: true, status: true } },
        purchaseOrders: { where: { deletedAt: null }, select: { id: true, poNumber: true, status: true } },
        poSources: { select: { purchaseOrder: { select: { id: true, poNumber: true, status: true, deletedAt: true } } } },
      },
    });

    if (!salesOrder) {
      return NextResponse.json({ error: "Sales order not found" }, { status: 404 });
    }

    const progress = (await loadSoProgress(prisma, [id]))[id];
    if (await canSeeSalesPrices()) return NextResponse.json({ ...salesOrder, progress });
    const { invoices: _invoices, ...rest } = salesOrder;
    return NextResponse.json({
      ...rest,
      items: salesOrder.items.map(({ unitPrice, subtotal, ...item }) => item),
      progress,
    });
  } catch (error) {
    console.error("GET /api/sales-orders/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    { const denied = await guard(["sales"], "edit"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json();
    const { customerId, poNumber, poDate, deliveryDate, status, notes, items } = body;

    // Lines keep their id: vendor POs and price requests point at them.
    const own = items ? new Set((await prisma.salesOrderItem.findMany({ where: { soId: id }, select: { id: true } })).map((i) => i.id)) : new Set<string>();

    const salesOrder = await prisma.salesOrder.update({
      where: { id },
      data: {
        customerId,
        poNumber,
        poDate: poDate ? new Date(poDate) : undefined,
        deliveryDate: deliveryDate ? new Date(deliveryDate) : null,
        status,
        notes,
        ...(items
          ? {
              items: {
                deleteMany: {},
                create: items.map((item: any, index: number) => ({
                  ...(own.has(item.id) ? { id: item.id } : {}),
                  lineNumber: index + 1,
                  partNumber: item.partNumber || null,
                  description: item.description,
                  quantity: item.quantity,
                  unit: item.unit,
                  unitPrice: item.unitPrice,
                  subtotal: Number(item.quantity) * Number(item.unitPrice),
                  notes: item.notes,
                })),
              },
            }
          : {}),
      },
      include: { customer: true, items: true },
    });

    return NextResponse.json(salesOrder);
  } catch (error) {
    console.error("PUT /api/sales-orders/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    { const denied = await guard(["sales"], "edit"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    await prisma.salesOrder.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/sales-orders/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
