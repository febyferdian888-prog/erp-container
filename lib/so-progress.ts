import { loadSoCoverage } from "./so-procurement";
import type { Prisma } from "@prisma/client";
import { counted } from "@/lib/format";
import { loadBilling } from "./order-billing";
import { loadServiceWork, type Handover } from "./service-work";
import { ISSUED, loadOrderStock, serviceCheck, type LineStock, type OrderStock } from "./stock-check";

export type SoProgressTone = "slate" | "indigo" | "amber" | "blue" | "green" | "red";

export interface SoProgress {
  key: string;
  label: string;
  tone: SoProgressTone;
  /** Services only: closed by a signed BASTP instead of a delivery order. */
  service?: boolean;
}

export interface SoProgressFacts {
  status: string;
  procurementSkipped: boolean;
  orderedQty: number;
  deliveredQty: number;
  hasDelivery: boolean;
  hasInvoice: boolean;
  poStatuses: string[];
  uncoveredItems?: number;
  deliveryDebt?: boolean;
  /** Orders under the current process: what is on the shelf, coming, or not asked for yet. */
  goods?: { ready: number; coming: number; short: number; shortItems: number };
  /** Goods billed ahead that still wait for this to be paid. */
  hold?: "invoice" | "down payment";
  /** Set on orders of services only. */
  work?: { handover: Pick<Handover, "status"> | null };
  /** The customer signed every delivery order that left. */
  signed?: boolean;
}

/** Services leave nothing to ship, so these orders follow the BASTP. */
function deriveService(f: SoProgressFacts, handover: Pick<Handover, "status"> | null): SoProgress {
  if (f.status === "draft") return { key: "draft", label: "Draft, not confirmed", tone: "slate" };
  if (handover?.status === "signed") return f.hasInvoice ? { key: "done", label: "Completed", tone: "green" } : { key: "waiting_invoice", label: "Awaiting invoice", tone: "blue" };
  if (handover) return { key: "waiting_signature", label: "Awaiting BASTP signature", tone: "amber" };
  if (f.hold) return { key: "waiting_payment", label: f.hold === "invoice" ? "Awaiting payment" : "Awaiting down payment", tone: "amber" };
  return { key: "waiting_handover", label: "Awaiting BASTP", tone: "indigo" };
}

/** Orders under the current process follow the goods: stock first, a request only for what is missing. */
function deriveCurrent(f: SoProgressFacts, goods: NonNullable<SoProgressFacts["goods"]>): SoProgress {
  if (f.status === "draft") return { key: "draft", label: "Draft, not confirmed", tone: "slate" };
  const fullyDelivered = f.hasDelivery && f.deliveredQty >= f.orderedQty;
  if (fullyDelivered) {
    if (!f.signed) return { key: "waiting_signature", label: "Awaiting customer signature", tone: "amber" };
    return f.hasInvoice ? { key: "done", label: "Completed", tone: "green" } : { key: "waiting_invoice", label: "Awaiting invoice", tone: "blue" };
  }
  if (goods.short > 0) {
    return goods.ready > 0 || goods.coming > 0 || f.hasDelivery
      ? { key: "partial_purchasing", label: `${counted(goods.shortItems, "item")} not requested yet`, tone: "amber" }
      : { key: "needs_purchasing", label: "Needs a Purchase Request", tone: "slate" };
  }
  if (f.hold && goods.coming === 0) return { key: "waiting_payment", label: f.hold === "invoice" ? "Awaiting payment" : "Awaiting down payment", tone: "amber" };
  if (goods.coming > 0) return goods.ready > 0 ? { key: "partial_received", label: "Goods partly arrived", tone: "indigo" } : { key: "waiting_vendor", label: "Awaiting vendor goods", tone: "indigo" };
  return f.hasDelivery ? { key: "partial_delivery", label: "Partly shipped, rest ready", tone: "amber" } : { key: "ready_to_ship", label: "Goods ready to ship", tone: "indigo" };
}

export function deriveSoProgress(f: SoProgressFacts): SoProgress {
  if (f.status === "cancelled") return { key: "cancelled", label: "Cancelled", tone: "red" };

  // Closed by hand (e.g. non-PKP customer, no delivery note or invoice on record).
  if (f.status === "invoiced" && !f.hasInvoice && !f.hasDelivery) return { key: "done", label: "Complete (closed manually)", tone: "green" };

  if (f.work) return deriveService(f, f.work.handover);
  if (f.goods) return deriveCurrent(f, f.goods);

  // An order for services only has nothing to put on a delivery order.
  const fullyDelivered = (f.hasDelivery || f.orderedQty === 0) && f.deliveredQty >= f.orderedQty;

  if (f.hasInvoice && fullyDelivered) return { key: "done", label: "Completed", tone: "green" };
  if (f.hasInvoice && f.deliveryDebt) return { key: "delivery_debt", label: "Back order (already invoiced)", tone: "amber" };
  // An invoice sent ahead says nothing about the goods, so before anything ships the order still follows its POs.
  if (f.hasInvoice && (f.hasDelivery || f.procurementSkipped)) return { key: "waiting_delivery", label: "Awaiting delivery", tone: "amber" };
  if (f.hasDelivery && f.deliveryDebt && !fullyDelivered) return { key: "delivery_debt", label: "Back order", tone: "amber" };
  if (f.hasDelivery) {
    return fullyDelivered
      ? { key: "waiting_invoice", label: "Awaiting invoice", tone: "blue" }
      : { key: "partial_delivery", label: "Partly shipped", tone: "amber" };
  }

  if (f.poStatuses.length > 0 && (f.uncoveredItems ?? 0) > 0) {
    return { key: "partial_purchasing", label: `Partly purchased (${counted(f.uncoveredItems ?? 0, "item")} without a PO)`, tone: "amber" };
  }
  if (f.poStatuses.length > 0) {
    const receivedAll = f.poStatuses.every((s) => s === "received" || s === "invoiced");
    const receivedAny = f.poStatuses.some((s) => s === "received" || s === "partial_received" || s === "invoiced");
    if (receivedAll) return { key: "ready_to_ship", label: "Goods ready to ship", tone: "indigo" };
    if (receivedAny) return { key: "partial_received", label: "Goods partly arrived", tone: "indigo" };
    return { key: "waiting_vendor", label: "Awaiting vendor goods", tone: "indigo" };
  }
  if (f.procurementSkipped) return { key: "ready_to_ship", label: "Ready to ship (from stock)", tone: "indigo" };
  return { key: "needs_purchasing", label: "Needs purchasing", tone: "slate" };
}

type Db = Prisma.TransactionClient | import("@prisma/client").PrismaClient;

export async function loadSoProgress(db: Db, soIds: string[]): Promise<Record<string, SoProgress>> {
  if (!soIds.length) return {};
  const coverage = await loadSoCoverage(db, soIds);
  const [orders, deliveries, billing, pos] = await Promise.all([
    db.salesOrder.findMany({
      where: { id: { in: soIds } },
      select: { id: true, companyId: true, flow: true, status: true, procurementSkippedAt: true, deliveryDebtAt: true, items: { select: { id: true, partNumber: true, quantity: true } } },
    }),
    db.delivery.findMany({
      where: { ...ISSUED, soId: { in: soIds } },
      select: { soId: true, status: true, items: { select: { soItemId: true, partNumber: true, quantity: true } } },
    }),
    loadBilling(db, soIds),
    db.purchaseOrder.findMany({
      where: {
        deletedAt: null,
        status: { not: "cancelled" },
        OR: [{ soId: { in: soIds } }, { sources: { some: { soId: { in: soIds } } } }],
      },
      select: { status: true, soId: true, sources: { select: { soId: true } } },
    }),
  ]);

  const work = await loadServiceWork(db, soIds);
  const isService = await serviceCheck(db, [...new Set(orders.map((o) => o.companyId))]);
  const current = orders.filter((o) => o.flow !== null);
  const stock: Record<string, OrderStock> = {};
  for (const companyId of new Set(current.map((o) => o.companyId))) {
    Object.assign(stock, await loadOrderStock(db, companyId, current.filter((o) => o.companyId === companyId).map((o) => o.id)));
  }
  const sum = (lines: LineStock[], pick: (l: LineStock) => number) => lines.reduce((s, l) => s + pick(l), 0);

  const out: Record<string, SoProgress> = {};
  for (const o of orders) {
    const lines = stock[o.id]?.lines;
    const myDeliveries = deliveries.filter((d) => d.soId === o.id);
    // Older orders never wait for a delivery order for their services. Current ones list services on it.
    const services = new Set(o.flow === null ? o.items.filter((i) => isService(o.companyId, i.partNumber)).map((i) => i.id) : []);
    const isGoods = (i: { soItemId: string | null; partNumber: string | null }) => (i.soItemId ? !services.has(i.soItemId) : !services.size || !isService(o.companyId, i.partNumber));
    const poStatuses = pos
      .filter((p) => p.soId === o.id || p.sources.some((s) => s.soId === o.id))
      .map((p) => p.status);
    const progress = deriveSoProgress({
      work: work.get(o.id),
      status: o.status,
      procurementSkipped: !!o.procurementSkippedAt,
      orderedQty: o.items.filter((i) => !services.has(i.id)).reduce((s, i) => s + Number(i.quantity), 0),
      deliveredQty: myDeliveries.reduce((s, d) => s + d.items.filter(isGoods).reduce((a, i) => a + Number(i.quantity), 0), 0),
      hasDelivery: myDeliveries.length > 0,
      hasInvoice: billing[o.id].closed,
      hold: billing[o.id].hold?.what,
      poStatuses,
      uncoveredItems: coverage[o.id]?.outstandingItems ?? 0,
      deliveryDebt: !!o.deliveryDebtAt,
      signed: myDeliveries.every((d) => d.status === "accepted"),
      goods: o.flow !== null && lines ? { ready: sum(lines, (l) => l.ready), coming: sum(lines, (l) => l.coming), short: sum(lines, (l) => l.short), shortItems: lines.filter((l) => l.short > 0).length } : undefined,
    });
    out[o.id] = work.has(o.id) ? { ...progress, service: true } : progress;
  }
  return out;
}
