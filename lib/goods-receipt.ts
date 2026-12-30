import type { Prisma } from "@prisma/client";
import { nextNumber } from "./document-number";

type Tx = Prisma.TransactionClient;

/**
 * Raises (or re-syncs) the draft goods receipt that's waiting for SCM once a PO
 * is sent/confirmed to a vendor — so there's always something to check against
 * when the delivery actually shows up, pre-filled with the ordered quantities
 * and the default warehouse, instead of SCM having to start a GR from a blank
 * form. Safe to call on every PO save: it no-ops once an active GR already
 * exists and has been confirmed (stockApplied), and re-syncs the draft's items
 * to the PO's current items if the PO was edited before SCM got to it.
 */
export async function ensureAutoGoodsReceipt(tx: Tx, poId: string, actorEmail: string | null) {
  const po = await tx.purchaseOrder.findUnique({ where: { id: poId }, include: { items: true } });
  if (!po || po.status === "cancelled") return;

  // Only an unconfirmed auto-draft blocks/needs re-syncing — a confirmed receipt (full or
  // partial) is a done historical record, not something to keep editing in place; any
  // quantity still outstanding after it gets a fresh draft of its own below.
  const pendingDraft = await tx.goodsReceipt.findFirst({
    where: { poId, deletedAt: null, autoCreated: true, stockApplied: false },
  });
  const outstanding = po.items.filter((item) => Number(item.quantity) - Number(item.receivedQty) > 0);

  if (pendingDraft) {
    await tx.goodsReceiptItem.deleteMany({ where: { grId: pendingDraft.id } });
    if (!outstanding.length) {
      await tx.goodsReceipt.update({ where: { id: pendingDraft.id }, data: { deletedAt: new Date() } });
      return;
    }
    await tx.goodsReceiptItem.createMany({
      data: outstanding.map((item) => ({
        grId: pendingDraft.id,
        poItemId: item.id,
        productId: item.productId,
        quantity: Number(item.quantity) - Number(item.receivedQty),
        unit: item.unit,
        condition: "good",
      })),
    });
    return;
  }

  if (!outstanding.length) return;

  const warehouse = await tx.warehouse.findFirst({
    where: { companyId: po.companyId, OR: [{ code: "WH-01" }, { name: { contains: "Main" } }, { name: { contains: "Utama" } }] },
  });

  await tx.goodsReceipt.create({
    data: {
      companyId: po.companyId,
      poId: po.id,
      warehouseId: warehouse?.id ?? null,
      receiptNumber: await nextNumber(tx, "GR", po.companyId),
      receiptDate: new Date(),
      status: "draft",
      stockApplied: false,
      autoCreated: true,
      notes: "Created automatically when the PO was sent to the vendor. The quantities still match the order, so check the actual quantities when the goods arrive.",
      createdBy: actorEmail,
      items: {
        create: outstanding.map((item) => ({
          poItemId: item.id,
          productId: item.productId,
          quantity: Number(item.quantity) - Number(item.receivedQty),
          unit: item.unit,
          condition: "good",
        })),
      },
    },
  });
}

/** The part of a line that matches the PO. Anything rejected goes back and is still owed by the vendor. */
export const acceptedQty = (item: { quantity: unknown; rejectedQty?: unknown }) => Math.max(0, Number(item.quantity) - Number(item.rejectedQty ?? 0));

/** What a line added to the shelves. Receipts from before rejections were counted kept defects out by condition alone. */
export const stockedQty = (item: { quantity: unknown; rejectedQty?: unknown; condition: string }) =>
  item.condition === "defect" && !Number(item.rejectedQty ?? 0) ? 0 : acceptedQty(item);

/** The product a received line belongs to: its own link, or the part number of the order line it was bought for. */
async function productOf(tx: Tx, companyId: string, item: { productId: string | null; poItemId: string | null }) {
  if (item.productId) return tx.product.findUnique({ where: { id: item.productId } });
  if (!item.poItemId) return null;
  const line = await tx.purchaseOrderItem.findUnique({ where: { id: item.poItemId }, select: { soItemId: true } });
  const wanted = line?.soItemId ? await tx.salesOrderItem.findUnique({ where: { id: line.soItemId }, select: { partNumber: true } }) : null;
  const sku = wanted?.partNumber?.trim();
  return sku ? tx.product.findFirst({ where: { companyId, deletedAt: null, sku: { equals: sku, mode: "insensitive" } } }) : null;
}

interface StockItem {
  id: string;
  poItemId: string | null;
  productId: string | null;
  quantity: Prisma.Decimal | number;
  rejectedQty?: Prisma.Decimal | number;
  condition: string;
}

/** Posts a goods receipt's items to PO receivedQty and warehouse stock. Runs once, the
 * first time a receipt is confirmed (see GoodsReceipt.stockApplied) — never call twice
 * for the same receipt or quantities will be double-counted. */
export async function applyGoodsReceiptToStock(
  tx: Tx,
  gr: { id: string; companyId: string; poId: string; warehouseId: string | null; receiptNumber: string },
  items: StockItem[],
  actorEmail: string | null
) {
  for (const item of items) {
    const qty = acceptedQty(item);
    if (qty <= 0) continue;

    if (item.poItemId) {
      await tx.purchaseOrderItem.update({
        where: { id: item.poItemId },
        data: { receivedQty: { increment: qty } },
      });
    }

    if (gr.warehouseId) {
      const product = await productOf(tx, gr.companyId, item);
      // Services are bought and done, but never sit on a shelf.
      if (product && product.itemType !== "service") {
        const existingStock = await tx.stock.findFirst({
          where: { warehouseId: gr.warehouseId, productId: product.id, locationId: null },
        });
        if (existingStock) {
          await tx.stock.update({ where: { id: existingStock.id }, data: { quantity: { increment: qty } } });
        } else {
          await tx.stock.create({ data: { warehouseId: gr.warehouseId, productId: product.id, quantity: qty } });
        }

        await tx.stockMovement.create({
          data: {
            warehouseId: gr.warehouseId,
            productId: product.id,
            unitId: product.unitId,
            referenceType: "GoodsReceipt",
            referenceId: gr.id,
            quantity: qty,
            type: "IN",
            reason: "Goods receipt",
            notes: `From receipt ${gr.receiptNumber}`,
            createdBy: actorEmail,
          },
        });
      }
    }
  }

  const poItems = await tx.purchaseOrderItem.findMany({ where: { poId: gr.poId } });
  const allReceived = poItems.every((i) => Number(i.receivedQty) >= Number(i.quantity));
  // Replacements arrived: whatever the vendor still owed on this PO is settled.
  if (allReceived) {
    await tx.supplierClaim.updateMany({
      where: { goodsReceipt: { poId: gr.poId }, status: { in: ["open", "returned"] } },
      data: { status: "resolved", outcome: "replaced", resolvedAt: new Date(), resolutionNotes: `Replaced with receipt ${gr.receiptNumber}` },
    });
  }
  const anyReceived = poItems.some((i) => Number(i.receivedQty) > 0);
  await tx.purchaseOrder.update({
    where: { id: gr.poId },
    data: { status: allReceived ? "received" : anyReceived ? "partial_received" : undefined },
  });
}

/** Counted lines as typed in: the rejected part decides the condition, so the two never disagree. */
export function countedLine(line: { quantity: unknown; rejectedQty?: unknown; notes?: unknown }) {
  const quantity = Number(line.quantity);
  const rejectedQty = Number(line.rejectedQty ?? 0);
  if (!Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(rejectedQty) || rejectedQty < 0) throw new CountError("Quantities must be 0 or more.");
  if (rejectedQty > quantity) throw new CountError("The rejected quantity cannot be more than what arrived.");
  const notes = typeof line.notes === "string" ? line.notes.trim() || null : null;
  if (rejectedQty > 0 && !notes) throw new CountError("Write what is wrong with the rejected goods in the line note.");
  return { quantity, rejectedQty, condition: rejectedQty === 0 ? "good" : rejectedQty === quantity ? "defect" : "partial", notes };
}

export class CountError extends Error {}

/** Goods that do not match the PO go back to the vendor: Purchasing gets one claim per receipt. */
export async function openClaim(tx: Tx, gr: { id: string; companyId: string; poId: string }, items: { rejectedQty: unknown; notes: string | null }[], actorEmail: string | null) {
  const bad = items.filter((i) => Number(i.rejectedQty) > 0);
  if (!bad.length || (await tx.supplierClaim.findFirst({ where: { grId: gr.id }, select: { id: true } }))) return;
  const po = await tx.purchaseOrder.findUnique({ where: { id: gr.poId }, select: { supplierId: true } });
  if (!po) return;
  await tx.supplierClaim.create({
    data: {
      companyId: gr.companyId,
      grId: gr.id,
      supplierId: po.supplierId,
      claimNumber: await nextNumber(tx, "CLM", gr.companyId),
      status: "open",
      reason: [...new Set(bad.map((i) => i.notes).filter(Boolean))].join("; ").slice(0, 500) || "Goods do not match the PO",
      createdBy: actorEmail,
    },
  });
}

/** No replacement is coming. When the PO waits for nothing else, it is closed with what did arrive. */
export async function closeShort(tx: Tx, poId: string) {
  const [items, receipts, claims] = await Promise.all([
    tx.purchaseOrderItem.findMany({ where: { poId } }),
    tx.goodsReceiptItem.findMany({ where: { goodsReceipt: { poId, deletedAt: null, stockApplied: true } }, select: { poItemId: true, rejectedQty: true } }),
    tx.supplierClaim.count({ where: { goodsReceipt: { poId, deletedAt: null }, status: { in: ["open", "returned"] } } }),
  ]);
  const rejected = (id: string) => receipts.filter((r) => r.poItemId === id).reduce((sum, r) => sum + Number(r.rejectedQty), 0);
  if (claims || items.some((i) => Number(i.receivedQty) + rejected(i.id) < Number(i.quantity))) return;
  await tx.goodsReceipt.updateMany({ where: { poId, deletedAt: null, autoCreated: true, stockApplied: false }, data: { deletedAt: new Date() } });
  await tx.purchaseOrder.update({ where: { id: poId }, data: { status: "received" } });
}
