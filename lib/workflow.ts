import type { Prisma } from "@prisma/client";
import { computeInvoiceMoney, nextDocumentStatus } from "./invoice-money";
import { billedOf, isAdvance } from "./billing";
import { loadServiceWork } from "./service-work";
import { ISSUED } from "./stock-check";

type Tx = Prisma.TransactionClient;

export async function recalcInvoiceStatus(tx: Tx, invoiceId: string) {
  const inv = await tx.invoice.findUnique({ where: { id: invoiceId } });
  if (!inv || inv.status === "cancelled") return;
  const money = computeInvoiceMoney(inv);
  const next = nextDocumentStatus(inv.status, money);
  if (next !== inv.status) await tx.invoice.update({ where: { id: invoiceId }, data: { status: next } });
}

export async function recalcSalesOrderStatus(tx: Tx, soId: string | null | undefined) {
  if (!soId) return;
  const so = await tx.salesOrder.findUnique({
    where: { id: soId },
    include: { items: true },
  });
  if (!so || so.status === "cancelled") return;

  const invoices = await tx.invoice.findMany({
    where: { soId, deletedAt: null, status: { not: "cancelled" } },
    select: { id: true, kind: true, status: true, totalAmount: true },
  });
  const delivered = await tx.deliveryItem.aggregate({
    _sum: { quantity: true },
    where: { delivery: { ...ISSUED, soId } },
  });
  const orderedQty = so.items.reduce((s, i) => s + Number(i.quantity), 0);
  // A signed BASTP hands over all the work of an order of services at once.
  const work = (await loadServiceWork(tx, [soId])).get(soId);
  const deliveredQty = work ? (work.handover?.status === "signed" ? orderedQty : 0) : Number(delivered._sum.quantity || 0);

  // An order billed ahead still has goods to hand over after its invoice.
  const closed = billedOf(so.billing, so.items, invoices).closed && (!isAdvance(so.billing) || deliveredQty >= orderedQty);
  if (closed) {
    if (so.status !== "invoiced") await tx.salesOrder.update({ where: { id: soId }, data: { status: "invoiced" } });
    return;
  }

  // A draft order with nothing shipped or billed stays draft; once a document exists it is no longer a draft.
  if (deliveredQty <= 0 && so.status === "draft") return;

  const next =
    deliveredQty <= 0 ? "confirmed" : deliveredQty >= orderedQty ? "delivered" : "partially_delivered";
  if (next !== so.status) await tx.salesOrder.update({ where: { id: soId }, data: { status: next } });
}

export class StockShortError extends Error {
  constructor(sku: string, have: number, need: number) {
    super(`Not enough stock of ${sku}: ${have.toLocaleString("id-ID")} available, ${need.toLocaleString("id-ID")} needed.`);
  }
}

// Delivery items are matched to the sparepart master by part number == product SKU.
export async function applyDeliveryStock(
  tx: Tx,
  delivery: { id: string; deliveryNumber: string; companyId: string; warehouseId: string | null },
  items: { partNumber: string | null; quantity: unknown }[],
  userEmail: string,
  /** An exception let the goods go without full stock on record: take what is there. */
  waived = false
) {
  if (!delivery.warehouseId) return;

  for (const item of items) {
    const sku = (item.partNumber || "").trim();
    if (!sku) continue;
    const product = await tx.product.findFirst({
      where: { companyId: delivery.companyId, sku: { equals: sku, mode: "insensitive" } },
    });
    if (!product || product.itemType === "service") continue;

    const wanted = Number(item.quantity);
    const stock = await tx.stock.findFirst({
      where: { warehouseId: delivery.warehouseId, productId: product.id, locationId: null },
    });
    const onHand = stock ? Number(stock.quantity) : 0;
    if (onHand < wanted && !waived) {
      throw new StockShortError(product.sku, onHand, wanted);
    }
    const qty = Math.min(wanted, Math.max(0, onHand));
    if (qty <= 0) continue;
    await tx.stock.update({ where: { id: stock!.id }, data: { quantity: { decrement: qty } } });
    await tx.stockMovement.create({
      data: {
        warehouseId: delivery.warehouseId,
        productId: product.id,
        unitId: product.unitId,
        referenceType: "Delivery",
        referenceId: delivery.id,
        quantity: qty,
        type: "OUT",
        reason: "Ship to customer",
        notes: `Shipped with ${delivery.deliveryNumber}`,
        createdBy: userEmail,
      },
    });
  }
}

export async function reverseDeliveryStock(tx: Tx, deliveryId: string) {
  const movements = await tx.stockMovement.findMany({
    where: { referenceType: "Delivery", referenceId: deliveryId },
  });
  for (const m of movements) {
    const stock = await tx.stock.findFirst({
      where: { warehouseId: m.warehouseId, productId: m.productId, locationId: null },
    });
    if (stock) {
      await tx.stock.update({ where: { id: stock.id }, data: { quantity: { increment: m.quantity } } });
    } else {
      await tx.stock.create({ data: { warehouseId: m.warehouseId, productId: m.productId, quantity: m.quantity } });
    }
  }
  await tx.stockMovement.deleteMany({ where: { referenceType: "Delivery", referenceId: deliveryId } });
}

export async function recalcBillStatus(tx: Tx, billId: string) {
  const bill = await tx.bill.findUnique({ where: { id: billId } });
  if (!bill || bill.status === "cancelled") return;
  const money = computeInvoiceMoney(bill);
  const next = nextDocumentStatus(bill.status, money, "received");
  if (next !== bill.status) await tx.bill.update({ where: { id: billId }, data: { status: next } });
}
