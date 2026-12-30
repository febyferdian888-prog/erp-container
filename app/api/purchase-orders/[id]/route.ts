import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { ApprovalRequiredError, assertReleaseAllowed } from "@/lib/approval";
import { guard } from "@/lib/rbac";
import { assertOpen, lockedResponse, purchaseLock } from "@/lib/flow-gate";
import { settleRequest } from "@/lib/purchase-link";
import { findUnlinkedProductLines, unlinkedProductMessage, withPartNumbers } from "@/lib/part-registry";
import { withNextNumber } from "@/lib/document-number";
import { ensureAutoGoodsReceipt } from "@/lib/goods-receipt";

const AUTO_GR_TRIGGER_STATUSES = new Set(["sent", "confirmed"]);

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    { const denied = await guard(["warehouse", "purchasing"], "view"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const purchaseOrder = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: {
        company: true,
        supplier: true,
        purchaseRequest: { select: { id: true, requestNumber: true } },
        salesOrder: { select: { id: true, soNumber: true, poNumber: true } },
        sources: { select: { salesOrder: { select: { id: true, soNumber: true, poNumber: true } } } },
        items: { orderBy: { lineNumber: "asc" } },
      },
    });

    if (!purchaseOrder) {
      return NextResponse.json({ error: "Purchase Order not found" }, { status: 404 });
    }

    return NextResponse.json({ ...purchaseOrder, items: await withPartNumbers(prisma, purchaseOrder.items) });
  } catch (error) {
    console.error("GET /api/purchase-orders/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    { const denied = await guard(["purchasing"], "edit"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json();
    const {
      supplierId,
      projectId,
      prId,
      soId,
      poDate,
      deliveryDate,
      paymentTerms,
      shipToAddress,
      ppnPercent,
      pphPercent,
      dpPercent,
      revisionNumber,
      status,
      notes,
      items,
    } = body;

    const existing = await prisma.purchaseOrder.findUnique({ where: { id }, include: { items: true, sources: { select: { soId: true } } } });
    if (!existing) return NextResponse.json({ error: "Purchase Order not found" }, { status: 404 });
    if (items) {
      for (const line of existing.items) {
        const received = Number(line.receivedQty);
        if (received <= 0) continue;
        const next = items.find((i: any) => i.id === line.id);
        if (!next) return NextResponse.json({ error: `${received} of "${line.description}" already received, so its line cannot be deleted.` }, { status: 400 });
        if (Number(next.quantity) < received) return NextResponse.json({ error: `The quantity of "${line.description}" cannot go below ${received}, which has already been received.` }, { status: 400 });
      }
      const bad = await findUnlinkedProductLines(prisma, existing.companyId, items);
      if (bad.length) return NextResponse.json({ error: unlinkedProductMessage(bad), code: "PRODUCT_NOT_LINKED" }, { status: 400 });
    }
    const total = items
      ? items.reduce((sum: number, i: any) => sum + Number(i.quantity) * Number(i.unitPrice), 0)
      : existing.items.reduce((sum, i) => sum + Number(i.subtotal), 0);
    if (prId && !(await prisma.purchaseRequest.count({ where: { id: prId, companyId: existing.companyId, deletedAt: null } }))) {
      return NextResponse.json({ error: "The chosen Purchase Request was deleted. Choose another one." }, { status: 400 });
    }
    if (status && status !== existing.status && existing.status === "draft" && status !== "cancelled") {
      assertOpen(await purchaseLock(prisma, { ...existing, prId: prId || existing.prId }));
    }
    try {
      await assertReleaseAllowed(prisma, "PurchaseOrder", id, total, existing.status, status);
    } catch (e) {
      if (e instanceof ApprovalRequiredError) return NextResponse.json({ error: e.message, code: "APPROVAL_REQUIRED" }, { status: 400 });
      throw e;
    }

    const poSoIds = [...new Set([...(existing.soId ? [existing.soId] : []), ...existing.sources.map((x) => x.soId)])];
    const validSoItemIds = new Set(
      poSoIds.length ? (await prisma.salesOrderItem.findMany({ where: { soId: { in: poSoIds } }, select: { id: true } })).map((x) => x.id) : []
    );

    // Receipts and bills point at these line ids, and the received and billed counts live on them.
    const kept = new Map(existing.items.map((line) => [line.id, line]));
    // Ordering more on a PO that was already complete opens it again; other edits leave it closed.
    const more = !!items && !status && ["received", "invoiced"].includes(existing.status) && items.some((i: any) => Number(i.quantity) > Number(kept.get(i.id)?.quantity ?? 0));
    const reopened = existing.items.some((line) => Number(line.receivedQty) > 0) ? "partial_received" : "confirmed";
    const purchaseOrder = await withNextNumber(() => prisma.$transaction(async (tx) => {
      const updated = await tx.purchaseOrder.update({
        where: { id },
        data: {
          supplierId,
          projectId: projectId === undefined ? undefined : projectId || null,
          ...(prId ? { prId } : {}),
          soId: soId || existing.soId || existing.sources[0]?.soId || null,
          poDate: poDate ? new Date(poDate) : undefined,
          deliveryDate: deliveryDate === undefined ? undefined : deliveryDate ? new Date(deliveryDate) : null,
          paymentTerms,
          shipToAddress: shipToAddress === undefined ? undefined : shipToAddress || null,
          ...(ppnPercent !== undefined ? { ppnPercent } : {}),
          ...(pphPercent !== undefined ? { pphPercent } : {}),
          ...(dpPercent !== undefined ? { dpPercent: Math.min(Math.max(Number(dpPercent) || 0, 0), 100) } : {}),
          ...(revisionNumber !== undefined ? { revisionNumber } : {}),
          status: more ? reopened : status,
          notes,
          ...(items
            ? {
                items: {
                  deleteMany: {},
                  create: items.map((item: any, index: number) => ({
                    ...(kept.has(item.id) ? { id: item.id, receivedQty: kept.get(item.id)!.receivedQty, invoicedQty: kept.get(item.id)!.invoicedQty } : {}),
                    productId: item.productId || null,
                    soItemId: item.soItemId && validSoItemIds.has(item.soItemId) ? item.soItemId : null,
                    lineNumber: index + 1,
                    description: item.description,
                    brand: item.brand || null,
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
        include: { items: true, supplier: true },
      });

      // Raise (or re-sync) the draft GR waiting for SCM once this PO is out to the vendor, and drop it when nothing more is expected.
      if (["draft", "cancelled", "received", "invoiced"].includes(updated.status)) {
        await tx.goodsReceipt.updateMany({ where: { poId: id, deletedAt: null, autoCreated: true, stockApplied: false }, data: { deletedAt: new Date() } });
      } else if (AUTO_GR_TRIGGER_STATUSES.has(updated.status) || items) {
        await ensureAutoGoodsReceipt(tx, id, session.user!.email!);
      }

      await settleRequest(tx, updated.prId);
      return updated;
    }));

    return NextResponse.json(purchaseOrder);
  } catch (error) {
    const locked = lockedResponse(error);
    if (locked) return locked;
    console.error("PUT /api/purchase-orders/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    { const denied = await guard(["purchasing"], "edit"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const gone = await prisma.purchaseOrder.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await settleRequest(prisma, gone.prId);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/purchase-orders/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
