import type { Prisma } from "@prisma/client";

export class RequestError extends Error {}

export interface RequestLine {
  productId?: string | null;
  partNumber?: string | null;
  soItemId?: string | null;
  description: string;
  quantity: number;
  unit?: string | null;
  estimatedPrice?: number;
  notes?: string | null;
}

/** Lines of a Purchase Request, checked against the Sales Order they are for. */
export async function requestLines(tx: Prisma.TransactionClient, companyId: string, soId: string | null, items: RequestLine[]) {
  if (!items?.length) throw new RequestError("Add at least one item.");
  if (items.some((i) => !(Number(i.quantity) > 0))) throw new RequestError("Every item needs a quantity above zero.");
  const order = soId
    ? await tx.salesOrder.findFirst({ where: { id: soId, companyId, deletedAt: null }, select: { status: true, items: { select: { id: true } } } })
    : null;
  if (soId && !order) throw new RequestError("The Sales Order for this request was not found.");
  if (order && ["draft", "cancelled"].includes(order.status)) throw new RequestError("Only a confirmed Sales Order can have a Purchase Request.");
  const known = new Set(order?.items.map((i) => i.id));
  const products = await tx.product.findMany({
    where: { companyId, deletedAt: null, id: { in: items.map((i) => i.productId).filter((v): v is string => !!v) } },
    select: { id: true, sku: true },
  });
  const skuOf = new Map(products.map((p) => [p.id, p.sku]));
  return items.map((i, index) => ({
    lineNumber: index + 1,
    productId: i.productId && skuOf.has(i.productId) ? i.productId : null,
    partNumber: (i.partNumber || "").trim() || (i.productId ? skuOf.get(i.productId) : null) || null,
    soItemId: i.soItemId && known.has(i.soItemId) ? i.soItemId : null,
    description: i.description,
    quantity: Number(i.quantity),
    unit: i.unit,
    estimatedPrice: Number(i.estimatedPrice) || 0,
    notes: i.notes,
  }));
}
