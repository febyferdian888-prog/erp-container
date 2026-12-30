import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextResponse } from "next/server";
import { billedOf, dpAmount, nextKind } from "@/lib/billing";
import { daysPast, isPast } from "@/lib/due";
import { percentOf } from "@/lib/format";
import { guard } from "@/lib/rbac";
import { ISSUED, serviceCheck } from "@/lib/stock-check";
import { loadBilling } from "@/lib/order-billing";
import { loadServiceWork } from "@/lib/service-work";
import { loadSoProgress } from "@/lib/so-progress";

const r2 = (n: number) => Math.round(n * 100) / 100;
const normPart = (s: string | null) => (s ? s.toUpperCase().replace(/[^A-Z0-9]/g, "") : "");
const keyOf = (partNumber: string | null, description: string) => normPart(partNumber) || description.trim().toLowerCase();

// Sales outstanding, in the order a deal travels: issued quotations still waiting to become a
// customer PO, sales orders not yet (fully) delivered, and sales orders not yet invoiced.
export async function GET() {
  try {
    { const denied = await guard(["sales"], "view"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      include: { memberships: { where: { isActive: true } } },
    });
    if (!user?.memberships.length) return NextResponse.json({ error: "No company access" }, { status: 403 });
    const companyIds = user.memberships.map((m) => m.companyId);
    const now = new Date();

    const quotes = await prisma.quotation.findMany({
      where: {
        companyId: { in: companyIds },
        deletedAt: null,
        status: { in: ["sent", "accepted"] },
        salesOrders: { none: { deletedAt: null, status: { not: "cancelled" } } },
      },
      select: {
        id: true, number: true, status: true, quotationDate: true, expiryDate: true, salesPic: true, nextFollowUpAt: true,
        ppnPercent: true, pphPercent: true,
        customer: { select: { name: true } },
        items: { select: { description: true, quantity: true, unit: true, subtotal: true }, orderBy: { lineNumber: "asc" } },
      },
      orderBy: { quotationDate: "asc" },
    });

    const quotations = quotes.map((q) => {
      const sub = q.items.reduce((s, i) => s + Number(i.subtotal), 0);
      return {
        id: q.id,
        number: q.number,
        status: q.status,
        customerName: q.customer.name,
        quotationDate: q.quotationDate,
        expiryDate: q.expiryDate,
        expired: isPast(q.expiryDate, now),
        ageDays: daysPast(q.quotationDate, now),
        salesPic: q.salesPic,
        nextFollowUpAt: q.nextFollowUpAt,
        followUpOverdue: isPast(q.nextFollowUpAt, now),
        value: r2(sub + (sub * Number(q.ppnPercent)) / 100 - (sub * Number(q.pphPercent)) / 100),
        items: q.items.map((i) => ({ description: i.description, quantity: Number(i.quantity), unit: i.unit })),
      };
    });

    const orders = await prisma.salesOrder.findMany({
      where: { companyId: { in: companyIds }, deletedAt: null, status: { not: "cancelled" } },
      select: {
        id: true, companyId: true, flow: true, billing: true, dpPercent: true, status: true, soNumber: true, poNumber: true, poDate: true, deliveryDate: true, deliveryDebtAt: true, deliveryDebtNote: true,
        customer: { select: { name: true } },
        items: { select: { id: true, lineNumber: true, partNumber: true, description: true, quantity: true, unit: true, subtotal: true }, orderBy: { lineNumber: "asc" } },
        deliveries: { where: ISSUED, select: { items: { select: { soItemId: true, partNumber: true, description: true, quantity: true } } } },
        invoices: { where: { deletedAt: null, status: { not: "cancelled" } }, select: { id: true, kind: true, status: true, totalAmount: true } },
      },
      orderBy: { poDate: "asc" },
    });
    const ids = orders.map((o) => o.id);
    const [progress, billing, isService, work] = await Promise.all([loadSoProgress(prisma, ids), loadBilling(prisma, ids), serviceCheck(prisma, companyIds), loadServiceWork(prisma, ids)]);

    const open = orders.filter((o) => progress[o.id]?.key !== "done");

    // Services wait here for their BASTP, and move on to invoicing once it is written.
    const deliveryAll = open
      .filter((o) => !work.get(o.id)?.handover)
      .map((o) => {
        // The link to the order line comes first: the customer's papers may use another part number.
        const pool = new Map<string, number>();
        const linked = new Map<string, number>();
        const mine = new Set(o.items.map((i) => i.id));
        for (const di of o.deliveries.flatMap((d) => d.items)) {
          const [map, k] = di.soItemId && mine.has(di.soItemId) ? [linked, di.soItemId] : [pool, keyOf(di.partNumber, di.description)];
          map.set(k, (map.get(k) ?? 0) + Number(di.quantity));
        }
        const goods = o.flow === null ? o.items.filter((i) => !isService(o.companyId, i.partNumber)) : o.items;
        const lines = goods.map((i) => {
          const k = keyOf(i.partNumber, i.description);
          const ordered = Number(i.quantity);
          const own = Math.min(linked.get(i.id) ?? 0, ordered);
          const loose = Math.min(pool.get(k) ?? 0, ordered - own);
          pool.set(k, (pool.get(k) ?? 0) - loose);
          const take = own + loose;
          return { description: i.description, partNumber: i.partNumber, unit: i.unit, ordered, delivered: take, remaining: ordered - take };
        });
        return { o, lines };
      })
      .filter(({ lines }) => lines.some((l) => l.remaining > 0.0001))
      .map(({ o, lines }) => ({
        id: o.id,
        soNumber: o.soNumber,
        customerPoNumber: o.poNumber,
        customerName: o.customer.name,
        deliveryDate: o.deliveryDate,
        late: isPast(o.deliveryDate, now),
        stage: progress[o.id]?.label ?? "-",
        current: o.flow !== null,
        service: work.has(o.id) && o.status !== "draft",
        ready: ["ready_to_ship", "partial_delivery", "partial_received"].includes(progress[o.id]?.key ?? "") && !billing[o.id].hold,
        hasDelivery: o.deliveries.length > 0,
        debtAt: o.deliveryDebtAt,
        debtNote: o.deliveryDebtNote,
        lines: lines.filter((l) => l.remaining > 0.0001),
      }));
    const delivery = deliveryAll.filter((d) => !d.debtAt);
    const debt = deliveryAll.filter((d) => !!d.debtAt);

    const invoicing = open
      // Orders under the current process come here once their goods are delivered.
      .filter((o) => {
        const bill = billedOf(o.billing, o.items, o.invoices);
        if (bill.closed) return false;
        if (o.flow === null || ["waiting_signature", "waiting_invoice"].includes(progress[o.id]?.key ?? "")) return true;
        // Billed ahead of the goods: the invoice is due as soon as the order is confirmed.
        return o.status !== "draft" && (o.billing === "cbd" || (o.billing === "staged" && nextKind(o, o.invoices, false) === "dp"));
      })
      .map((o) => {
        const ordered = o.items.reduce((s, i) => s + Number(i.quantity), 0);
        const delivered = work.get(o.id)?.handover ? ordered : o.deliveries.reduce((s, d) => s + d.items.reduce((a, i) => a + Number(i.quantity), 0), 0);
        const signed = progress[o.id]?.key === "waiting_invoice";
        const kind = o.billing === "staged" ? nextKind(o, o.invoices, signed) : "full";
        return {
          id: o.id,
          soNumber: o.soNumber,
          customerPoNumber: o.poNumber,
          customerName: o.customer.name,
          kind,
          value: r2(kind === "dp" ? dpAmount(o) : billedOf(o.billing, o.items, o.invoices).left),
          deliveredShare: percentOf(delivered, ordered),
          signed: o.flow === null || signed || o.billing === "cbd" || kind === "dp",
          stage: progress[o.id]?.label ?? "-",
          poDate: o.poDate,
          items: o.items.map((i) => ({ description: i.description, quantity: Number(i.quantity), unit: i.unit })),
        };
      })
      .sort((a, b) => b.deliveredShare - a.deliveredShare);

    return NextResponse.json({
      quotations,
      quotationValue: r2(quotations.reduce((s, q) => s + q.value, 0)),
      delivery,
      deliveryItems: delivery.reduce((s, d) => s + d.lines.length, 0),
      debt,
      debtItems: debt.reduce((s, d) => s + d.lines.length, 0),
      invoicing,
      invoicingValue: r2(invoicing.reduce((s, i) => s + i.value, 0)),
    });
  } catch (error) {
    console.error("GET /api/sales/outstanding error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
