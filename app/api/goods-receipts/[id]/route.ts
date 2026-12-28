import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { guard } from "@/lib/rbac";
import { nextNumber } from "@/lib/document-number";
import { applyGoodsReceiptToStock, ensureAutoGoodsReceipt } from "@/lib/goods-receipt";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    { const denied = await guard(["purchasing"], "view"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const goodsReceipt = await prisma.goodsReceipt.findUnique({
      where: { id },
      include: {
        company: true,
        purchaseOrder: {
          include: { supplier: true, items: true },
        },
        warehouse: { select: { id: true, code: true, name: true } },
        items: true,
        claims: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    });

    if (!goodsReceipt) {
      return NextResponse.json({ error: "Goods receipt not found" }, { status: 404 });
    }

    const products = await prisma.product.findMany({
      where: { id: { in: goodsReceipt.items.map((i) => i.productId).filter((v): v is string => !!v) } },
      select: { id: true, sku: true, name: true },
    });
    const items = goodsReceipt.items.map((item) => {
      const line = goodsReceipt.purchaseOrder.items.find((i) => i.id === item.poItemId);
      const product = products.find((p) => p.id === item.productId);
      return { ...item, partNumber: product?.sku ?? null, description: line?.description ?? product?.name ?? "Unnamed item", ordered: Number(line?.quantity ?? item.quantity), arrived: Number(line?.receivedQty ?? 0) };
    });
    return NextResponse.json({ ...goodsReceipt, items });
  } catch (error) {
    console.error("GET /api/goods-receipts/[id] error:", error);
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
    const { status, notes, warehouseId, receiptDate, items } = body;

    const user = await prisma.user.findUnique({ where: { email: session.user.email } });
    const existing = await prisma.goodsReceipt.findUnique({
      where: { id },
      include: { items: true, purchaseOrder: { select: { supplierId: true } } },
    });
    if (!existing) return NextResponse.json({ error: "Goods receipt not found" }, { status: 404 });

    // Confirming an auto-raised draft: this is the first time its quantities post to
    // PO receivedQty / warehouse stock (see lib/goods-receipt.ts — never twice).
    const isConfirming = !existing.stockApplied && status && status !== "draft";

    const QC_DONE_STATUSES = ["inspected", "accepted", "rejected"];
    const enteringQcDone = QC_DONE_STATUSES.includes(status) && !existing.inspectedByName;

    const goodsReceipt = await prisma.$transaction(async (tx) => {
      // While still a draft, SCM can correct quantities/condition before confirming.
      if (items && !existing.stockApplied) {
        for (const it of items) {
          await tx.goodsReceiptItem.update({
            where: { id: it.id },
            data: { quantity: it.quantity, condition: it.condition, notes: it.notes },
          });
        }
        await tx.goodsReceipt.update({
          where: { id },
          data: {
            ...(warehouseId !== undefined ? { warehouseId: warehouseId || null } : {}),
            ...(receiptDate ? { receiptDate: new Date(receiptDate) } : {}),
          },
        });
      }

      const updated = await tx.goodsReceipt.update({
        where: { id },
        data: {
          status,
          notes,
          ...(isConfirming ? { stockApplied: true } : {}),
          ...(enteringQcDone
            ? { inspectedByName: user?.name || session.user!.email, inspectedAt: new Date() }
            : {}),
        },
        include: { items: true, purchaseOrder: { select: { poNumber: true } } },
      });

      if (isConfirming) {
        await applyGoodsReceiptToStock(
          tx,
          { id: updated.id, poId: existing.poId, warehouseId: updated.warehouseId, receiptNumber: updated.receiptNumber },
          updated.items,
          session.user!.email!
        );
        // If this only covered part of the PO, raise a fresh draft for what's still outstanding.
        await ensureAutoGoodsReceipt(tx, existing.poId, session.user!.email!);
      }

      const hasIssueItems = updated.items.some((i) => i.condition === "defect" || i.condition === "partial");
      const needsClaim = QC_DONE_STATUSES.includes(status) && hasIssueItems;
      if (needsClaim && existing.purchaseOrder.supplierId) {
        const alreadyClaimed = await tx.supplierClaim.findFirst({ where: { grId: id } });
        if (!alreadyClaimed) {
          await tx.supplierClaim.create({
            data: {
              companyId: existing.companyId,
              grId: id,
              supplierId: existing.purchaseOrder.supplierId,
              claimNumber: await nextNumber(tx, "CLM", existing.companyId),
              status: "open",
              reason: "Created automatically because damaged or incomplete goods were found during inspection.",
              createdBy: user?.id || null,
            },
          });
        }
      }

      return updated;
    });

    return NextResponse.json(goodsReceipt);
  } catch (error) {
    console.error("PUT /api/goods-receipts/[id] error:", error);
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

    await prisma.$transaction(async (tx) => {
      const gr = await tx.goodsReceipt.findUnique({ where: { id }, include: { items: true } });
      if (!gr) throw new Error("Goods receipt not found");

      // An unconfirmed auto-draft never touched stock/receivedQty, so there's nothing to reverse.
      if (gr.stockApplied) {
        for (const item of gr.items) {
          if (item.poItemId) {
            await tx.purchaseOrderItem.update({
              where: { id: item.poItemId },
              data: { receivedQty: { decrement: Number(item.quantity) } },
            });
          }

        }

        // Reverses what really went into stock; damaged goods never did.
        const moves = await tx.stockMovement.findMany({ where: { referenceType: "GoodsReceipt", referenceId: gr.id } });
        for (const move of moves) {
          await tx.stock.updateMany({
            where: { warehouseId: move.warehouseId, productId: move.productId, locationId: null },
            data: { quantity: { decrement: Number(move.quantity) } },
          });
        }
        await tx.stockMovement.deleteMany({ where: { referenceType: "GoodsReceipt", referenceId: gr.id } });
      }

      await tx.goodsReceipt.update({ where: { id }, data: { deletedAt: new Date() } });
      if (!gr.stockApplied) return;

      const poItems = await tx.purchaseOrderItem.findMany({ where: { poId: gr.poId } });
      const allReceived = poItems.every((i) => Number(i.receivedQty) >= Number(i.quantity));
      const anyReceived = poItems.some((i) => Number(i.receivedQty) > 0);
      await tx.purchaseOrder.update({
        where: { id: gr.poId },
        data: { status: allReceived ? "received" : anyReceived ? "partial_received" : "confirmed" },
      });
      await ensureAutoGoodsReceipt(tx, gr.poId, session.user!.email!);
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/goods-receipts/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
