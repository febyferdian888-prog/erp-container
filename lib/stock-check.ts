import type { Prisma, PrismaClient } from "@prisma/client";

type Db = Prisma.TransactionClient | PrismaClient;

/** Deliveries whose goods have left the warehouse. Older records left it the moment they were created. */
export const ISSUED: Prisma.DeliveryWhereInput = {
  deletedAt: null,
  OR: [{ flow: null, status: { not: "cancelled" } }, { status: { in: ["in_transit", "delivered", "accepted"] } }],
};

const key = (part: string | null | undefined) => (part || "").trim().toUpperCase();

/** Stock on hand per part number, over every warehouse of the company; Infinity for services. */
export async function onHandByPart(db: Db, companyId: string, parts: (string | null | undefined)[]) {
  const wanted = [...new Set(parts.map(key).filter(Boolean))];
  const out = new Map<string, number>();
  if (!wanted.length) return out;
  const products = await db.product.findMany({
    where: { companyId, deletedAt: null, OR: wanted.map((sku) => ({ sku: { equals: sku, mode: "insensitive" as const } })) },
    select: { sku: true, itemType: true, stocks: { select: { quantity: true } } },
  });
  // A service is never on a shelf and never runs out.
  for (const p of products) out.set(key(p.sku), p.itemType === "service" ? Infinity : p.stocks.reduce((sum, s) => sum + Number(s.quantity), 0));
  return out;
}

/** Tells the services of a company from its goods, by part number. */
export async function serviceCheck(db: Db, companyIds: string[]) {
  const services = await db.product.findMany({ where: { companyId: { in: companyIds }, deletedAt: null, itemType: "service" }, select: { companyId: true, sku: true } });
  const known = new Set(services.map((p) => `${p.companyId} ${key(p.sku)}`));
  return (companyId: string, partNumber: string | null) => known.has(`${companyId} ${key(partNumber)}`);
}

export interface LineStock {
  id: string;
  lineNumber: number;
  partNumber: string | null;
  description: string;
  unit: string | null;
  quantity: number;
  /** Left the warehouse for the customer. */
  issued: number;
  /** In the warehouse and set aside for this line: bought for it, or free stock in order of arrival. */
  ready: number;
  /** Requested or on order, not arrived yet. */
  coming: number;
  /** Nobody has asked for this yet. */
  short: number;
}

export interface OrderStock {
  lines: LineStock[];
  /** An Owner or Admin allowed the goods to leave without stock on record. */
  waived: boolean;
}

/**
 * What the warehouse can hand over for each open order. Free stock is given to the oldest
 * order first, so two orders never count the same goods.
 */
export async function loadOrderStock(db: Db, companyId: string, soIds?: string[]): Promise<Record<string, OrderStock>> {
  // Orders invoiced ahead of delivery still have goods to hand over.
  const early = await db.stageException.findMany({ where: { companyId, rule: "order.delivery" }, select: { referenceId: true } });
  const also = [...early.map((e) => e.referenceId), ...(soIds ?? [])];
  const found = await db.salesOrder.findMany({
    where: { companyId, deletedAt: null, flow: { not: null }, OR: [{ status: { in: ["confirmed", "partially_delivered"] } }, { id: { in: also }, status: { not: "cancelled" } }] },
    select: {
      id: true, status: true, projectId: true,
      items: { orderBy: { lineNumber: "asc" }, select: { id: true, lineNumber: true, partNumber: true, description: true, unit: true, quantity: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  if (!found.length) return {};
  // A draft order has no claim on stock before the confirmed ones.
  const sorted = [...found.filter((o) => o.status !== "draft"), ...found.filter((o) => o.status === "draft")];
  const onHand = await onHandByPart(db, companyId, sorted.flatMap((o) => o.items.map((i) => i.partNumber)));
  // Nothing leaves the warehouse for an order of services only; its BASTP closes it (lib/service-work.ts).
  const orders = sorted.filter((o) => !o.items.length || o.items.some((i) => onHand.get(key(i.partNumber)) !== Infinity));
  if (!orders.length) return {};
  const ids = orders.map((o) => o.id);
  const lineIds = orders.flatMap((o) => o.items.map((i) => i.id));

  const [shipped, bought, requested, waivers] = await Promise.all([
    db.deliveryItem.findMany({ where: { delivery: { ...ISSUED, soId: { in: ids } } }, select: { soItemId: true, quantity: true } }),
    db.purchaseOrderItem.findMany({
      where: { soItemId: { in: lineIds }, purchaseOrder: { deletedAt: null, status: { not: "cancelled" } } },
      select: { soItemId: true, quantity: true, receivedQty: true, purchaseOrder: { select: { status: true } } },
    }),
    db.purchaseRequestItem.findMany({
      where: { soItemId: { in: lineIds }, purchaseRequest: { deletedAt: null, status: { in: ["draft", "approved"] } } },
      select: { soItemId: true, quantity: true },
    }),
    db.stageException.findMany({ where: { referenceType: "SalesOrder", referenceId: { in: ids }, rule: "order.goods" }, select: { referenceId: true } }),
  ]);

  const sums = (rows: { soItemId: string | null }[], pick: (row: never) => unknown) => {
    const map = new Map<string, number>();
    for (const row of rows) if (row.soItemId) map.set(row.soItemId, (map.get(row.soItemId) ?? 0) + Number(pick(row as never)));
    return (id: string) => map.get(id) ?? 0;
  };
  const issuedOf = sums(shipped, (r: { quantity: unknown }) => r.quantity);
  // A PO closed short (the vendor credited the rest) brings nothing more.
  const orderedOf = sums(bought, (r: { quantity: unknown; receivedQty: unknown; purchaseOrder: { status: string } }) => (["received", "invoiced"].includes(r.purchaseOrder.status) ? r.receivedQty : r.quantity));
  const receivedOf = sums(bought, (r: { receivedQty: unknown }) => r.receivedQty);
  const requestedOf = sums(requested, (r: { quantity: unknown }) => r.quantity);

  // Goods bought for a line are its own; only what is left over is free for others.
  const own = new Map<string, number>();
  const free = new Map(onHand);
  for (const o of orders) {
    for (const i of o.items) {
      const left = Math.max(0, Number(i.quantity) - issuedOf(i.id));
      const held = Math.min(left, Math.max(0, receivedOf(i.id) - issuedOf(i.id)));
      own.set(i.id, held);
      const part = key(i.partNumber);
      if (part && free.has(part)) free.set(part, free.get(part)! - held);
    }
  }

  const waived = new Set(waivers.map((w) => w.referenceId));
  const out: Record<string, OrderStock> = {};
  for (const o of orders) {
    // Goods of a fabrication project come from the workshop, not from the shelves.
    const outside = waived.has(o.id) || !!o.projectId;
    out[o.id] = {
      waived: outside,
      lines: o.items.map((i) => {
        const quantity = Number(i.quantity);
        const issued = issuedOf(i.id);
        const left = Math.max(0, quantity - issued);
        const held = own.get(i.id)!;
        const part = key(i.partNumber);
        const spare = Math.max(0, free.get(part) ?? 0);
        const taken = Math.min(left - held, spare);
        if (taken > 0) free.set(part, spare - taken);
        const ready = outside ? left : held + Math.max(0, taken);
        const coming = outside ? 0 : Math.min(left - ready, Math.max(0, Math.max(orderedOf(i.id), requestedOf(i.id)) - receivedOf(i.id)));
        return { id: i.id, lineNumber: i.lineNumber, partNumber: i.partNumber, description: i.description, unit: i.unit, quantity, issued, ready, coming, short: Math.max(0, left - ready - coming) };
      }),
    };
  }
  return out;
}
