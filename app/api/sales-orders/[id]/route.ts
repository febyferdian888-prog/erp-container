import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { guard, canSeeSalesPrices } from "@/lib/rbac";
import { loadSoProgress } from "@/lib/so-progress";
import { spmkOf } from "@/lib/service-work";
import { dpOf, isBilling } from "@/lib/billing";
import { loadBilling } from "@/lib/order-billing";
import { rupiah } from "@/lib/format";
import { assertOpen, lockedResponse, orderLock, signedLock } from "@/lib/flow-gate";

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
        handovers: { where: { deletedAt: null, status: { not: "cancelled" } }, select: { id: true, number: true, status: true } },
        invoices: { where: { deletedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true, invoiceNumber: true, status: true, kind: true, totalAmount: true, grandTotal: true, paidAmount: true, pphAmount: true, dueDate: true } },
        purchaseRequests: { where: { deletedAt: null }, select: { id: true, requestNumber: true, status: true } },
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
    const { customerId, quotationId, poNumber, poDate, deliveryDate, status, notes, items } = body;

    const before = await prisma.salesOrder.findFirst({ where: { id, deletedAt: null }, select: { id: true, flow: true, status: true, quotationId: true, companyId: true, billing: true, dpPercent: true } });
    if (!before) return NextResponse.json({ error: "Sales order not found" }, { status: 404 });
    if (quotationId && !(await prisma.quotation.count({ where: { id: quotationId, companyId: before.companyId, deletedAt: null } }))) {
      return NextResponse.json({ error: "The chosen quotation was deleted. Choose another one." }, { status: 400 });
    }
    if (before.flow !== null && status && status !== before.status) {
      if (status === "invoiced") assertOpen(await signedLock(prisma, id));
      if (["partially_delivered", "delivered"].includes(status)) {
        return NextResponse.json({ error: "This stage follows from the delivery orders or the BASTP and the invoice, so it cannot be set by hand." }, { status: 400 });
      }
      if (before.status === "draft" && status === "confirmed") {
        assertOpen(await orderLock(prisma, { ...before, quotationId: quotationId || before.quotationId }));
      }
    }

    const billing = before.flow !== null && isBilling(body.billing) ? { billing: body.billing, dpPercent: dpOf(body) } : null;
    const money = (await loadBilling(prisma, [id]))[id];
    if (billing && money.billed > 0 && (billing.billing !== before.billing || billing.dpPercent !== (before.dpPercent === null ? null : Number(before.dpPercent)))) {
      return NextResponse.json({ error: "This order already has an invoice, so the way it is billed can no longer change. Cancel or delete that invoice first." }, { status: 400 });
    }
    if (before.billing === "staged" && items && items.reduce((sum: number, i: any) => sum + Number(i.quantity) * Number(i.unitPrice), 0) < money.billed - 0.5) {
      return NextResponse.json({ error: `Invoices worth ${rupiah(money.billed)} have been made for this order, so its value cannot go below that.` }, { status: 400 });
    }

    // Lines keep their id: vendor POs and price requests point at them.
    const own = items ? new Set((await prisma.salesOrderItem.findMany({ where: { soId: id }, select: { id: true } })).map((i) => i.id)) : new Set<string>();

    const salesOrder = await prisma.salesOrder.update({
      where: { id },
      data: {
        customerId,
        ...(quotationId ? { quotationId } : {}),
        poNumber,
        poDate: poDate ? new Date(poDate) : undefined,
        deliveryDate: deliveryDate ? new Date(deliveryDate) : null,
        status,
        notes,
        ...(body.spmkNumber !== undefined ? spmkOf(body) : {}),
        ...billing,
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
    const locked = lockedResponse(error);
    if (locked) return locked;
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
