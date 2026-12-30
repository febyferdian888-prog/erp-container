import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextResponse } from "next/server";
import { guard, getAccess } from "@/lib/rbac";
import { can } from "@/lib/rbac-shared";
import { agingBucket, computeInvoiceMoney, type AgingBucket } from "@/lib/invoice-money";
import { billedOf } from "@/lib/billing";
import { loadSoProgress } from "@/lib/so-progress";

export async function GET() {
  try {
    { const denied = await guard(["reports", "finance"], "view"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      include: { memberships: true },
    });
    if (!user?.memberships.length) {
      return NextResponse.json({ error: "No company access" }, { status: 403 });
    }
    const companyId = { in: user.memberships.map((m) => m.companyId) };
    const live = { companyId, deletedAt: null };

    const [rfqs, quotations, salesOrders, invoices, purchaseOrders, bills] = await Promise.all([
      prisma.rFQ.findMany({
        where: live,
        select: { id: true, number: true, status: true, requestDate: true, customer: { select: { name: true } }, _count: { select: { quotations: true } } },
      }),
      prisma.quotation.findMany({
        where: live,
        select: { id: true, status: true, items: { select: { subtotal: true } } },
      }),
      prisma.salesOrder.findMany({
        where: live,
        select: {
          id: true, soNumber: true, poNumber: true, status: true, poDate: true, billing: true,
          customer: { select: { id: true, name: true } },
          items: { select: { subtotal: true } },
          deliveries: { where: { deletedAt: null, status: { not: "cancelled" } }, select: { id: true } },
          handovers: { where: { deletedAt: null, status: "signed" }, select: { id: true } },
        },
      }),
      prisma.invoice.findMany({
        where: { ...live, status: { not: "cancelled" } },
        select: {
          id: true, invoiceNumber: true, invoiceDate: true, dueDate: true, status: true,
          grandTotal: true, totalAmount: true, taxAmount: true, paidAmount: true, pphAmount: true, soId: true, kind: true,
          items: { orderBy: { lineNumber: "asc" }, select: { lineNumber: true, partNumber: true, description: true, quantity: true, unit: true, unitPrice: true, subtotal: true } },
          customer: { select: { id: true, name: true } },
        },
      }),
      prisma.purchaseOrder.findMany({
        where: { ...live, status: { not: "cancelled" }, soId: { not: null } },
        select: {
          id: true, soId: true, status: true, items: { select: { subtotal: true } },
          // A "PO gabungan" can cover several Sales Orders at once (Temuan 6
          // feature); soId above only ever holds the FIRST one, so the full
          // set is read from here to split cost across all of them (Tahap 7 audit).
          sources: { select: { soId: true, salesOrder: { select: { items: { select: { subtotal: true } } } } } },
        },
      }),
      prisma.bill.findMany({
        where: { ...live, status: { not: "cancelled" } },
        select: {
          id: true, billNumber: true, vendorInvoiceNumber: true, billDate: true, dueDate: true, status: true,
          totalAmount: true, grandTotal: true, paidAmount: true, pphAmount: true, poId: true, soId: true,
          supplier: { select: { id: true, name: true } },
          items: { orderBy: { lineNumber: "asc" }, select: { lineNumber: true, soId: true, description: true, quantity: true, unit: true, unitPrice: true, subtotal: true } },
        },
      }),
    ]);

    const sum = (xs: { subtotal: unknown }[]) => xs.reduce((s, i) => s + Number(i.subtotal), 0);
    // A new order keeps the stored status "draft" until someone moves it, so only cancelled ones are left out.
    const activeSo = salesOrders.filter((s) => s.status !== "cancelled");
    const progress = await loadSoProgress(prisma, activeSo.map((s) => s.id));
    const closed = (id: string) => progress[id]?.key === "done";
    const soValue = (s: (typeof salesOrders)[number]) => sum(s.items);

    // ---- Pipeline ----
    // A draft invoice is not booked yet, so it is neither sales nor a receivable.
    const issued = invoices.filter((i) => i.status !== "draft");
    const offered = quotations.filter((q) => q.status !== "draft" && q.status !== "cancelled");
    const bill = new Map(activeSo.map((s) => [s.id, billedOf(s.billing, s.items, invoices.filter((i) => i.soId === s.id))]));
    const paidInvoices = issued.filter((i) => Number(i.paidAmount) >= Number(i.grandTotal) && Number(i.grandTotal) > 0);
    const handedOver = (s: (typeof activeSo)[number]) => s.deliveries.length > 0 || s.handovers.length > 0;
    const funnel = [
      { key: "rfq", label: "RFQs received", count: rfqs.length, value: null as number | null },
      { key: "quotation", label: "Quotations sent", count: offered.length, value: offered.reduce((s, q) => s + sum(q.items), 0) },
      { key: "so", label: "Sales Orders", count: activeSo.length, value: activeSo.reduce((s, o) => s + soValue(o), 0) },
      { key: "delivered", label: "Sales Orders delivered", count: activeSo.filter(handedOver).length, value: activeSo.filter(handedOver).reduce((s, o) => s + soValue(o), 0) },
      { key: "invoiced", label: "Invoices issued", count: issued.length, value: issued.reduce((s, i) => s + Number(i.totalAmount), 0) },
      { key: "paid", label: "Invoices paid", count: paidInvoices.length, value: paidInvoices.reduce((s, i) => s + Number(i.totalAmount), 0) },
    ];

    const byCustomer = new Map<string, { name: string; soCount: number; soValue: number; invoicedNet: number; invoicedTax: number; invoiced: number; paid: number }>();
    const row = (id: string, name: string) => {
      if (!byCustomer.has(id)) byCustomer.set(id, { name, soCount: 0, soValue: 0, invoicedNet: 0, invoicedTax: 0, invoiced: 0, paid: 0 });
      return byCustomer.get(id)!;
    };
    for (const s of activeSo) {
      const r = row(s.customer.id, s.customer.name);
      r.soCount++;
      r.soValue += soValue(s);
    }
    for (const i of issued) {
      const r = row(i.customer.id, i.customer.name);
      r.invoicedNet += Number(i.totalAmount);
      r.invoicedTax += Number(i.taxAmount);
      r.invoiced += Number(i.grandTotal);
      r.paid += Number(i.paidAmount);
    }
    const customers = [...byCustomer.values()].sort((a, b) => b.soValue - a.soValue);

    const stalledRfqs = rfqs
      .filter((r) => (r.status === "sent" || r.status === "draft") && r._count.quotations === 0)
      .sort((a, b) => a.requestDate.getTime() - b.requestDate.getTime())
      .map((r) => ({ id: r.id, number: r.number, customer: r.customer.name, date: r.requestDate }));
    const notDelivered = activeSo
      .filter((s) => !handedOver(s) && !closed(s.id))
      .map((s) => ({ id: s.id, soNumber: s.soNumber, poNumber: s.poNumber, customer: s.customer.name, value: soValue(s), date: s.poDate }));
    const notInvoiced = activeSo
      .filter((s) => handedOver(s) && !bill.get(s.id)!.closed && !closed(s.id))
      .map((s) => ({ id: s.id, soNumber: s.soNumber, poNumber: s.poNumber, customer: s.customer.name, value: bill.get(s.id)!.left, date: s.poDate }));

    // ---- Aging (piutang dan utang) ----
    const now = new Date();
    type AgingDoc = {
      id: string; number: string; party: string; date: Date; dueDate: Date | null; money: ReturnType<typeof computeInvoiceMoney>;
      items: { lineNumber: number; partNumber: string | null; description: string; quantity: number; unit: string | null; unitPrice: number; subtotal: number }[];
    };
    const buildAging = (docs: AgingDoc[]) => {
      const buckets = (["not_due", "1-30", "31-60", "61-90", "90+"] as AgingBucket[]).map((key) => ({ key, total: 0, count: 0 }));
      const rows = docs
        .filter((d) => d.money.balanceDue > 0.5)
        .map((d) => {
          const bucket = agingBucket(d.money);
          const at = buckets.find((b) => b.key === bucket)!;
          at.total += d.money.balanceDue;
          at.count++;
          return {
            id: d.id, invoiceNumber: d.number, customer: d.party, invoiceDate: d.date, dueDate: d.dueDate,
            grandTotal: d.money.grandTotal, balance: d.money.balanceDue, daysOverdue: d.money.daysOverdue, bucket, items: d.items,
          };
        })
        .sort((x, y) => y.daysOverdue - x.daysOverdue);
      const byParty = new Map<
        string,
        { customer: string; invoiceCount: number; totalInvoice: number; balance: number; oldest: number; buckets: Record<string, number> }
      >();
      for (const r of rows) {
        const c = byParty.get(r.customer) ?? {
          customer: r.customer, invoiceCount: 0, totalInvoice: 0, balance: 0, oldest: 0,
          buckets: Object.fromEntries(buckets.map((b) => [b.key, 0])),
        };
        c.invoiceCount++;
        c.totalInvoice += r.grandTotal;
        c.balance += r.balance;
        c.oldest = Math.max(c.oldest, r.daysOverdue);
        c.buckets[r.bucket] += r.balance;
        byParty.set(r.customer, c);
      }
      return {
        buckets,
        totalOutstanding: rows.reduce((t, r) => t + r.balance, 0),
        overdueOutstanding: buckets.slice(1).reduce((t, x) => t + x.total, 0),
        byCustomer: [...byParty.values()].sort((x, y) => y.balance - x.balance),
        invoices: rows,
      };
    };
    // Without a due date a document counts as due on its own date.
    const aging = buildAging(
      issued.map((i) => ({
        id: i.id, number: i.invoiceNumber, party: i.customer.name, date: i.invoiceDate, dueDate: i.dueDate,
        money: computeInvoiceMoney({ ...i, dueDate: i.dueDate ?? i.invoiceDate }, now),
        items: i.items.map((it) => ({ lineNumber: it.lineNumber, partNumber: it.partNumber, description: it.description, quantity: Number(it.quantity), unit: it.unit, unitPrice: Number(it.unitPrice), subtotal: Number(it.subtotal) })),
      }))
    );
    const payables = buildAging(
      bills
        .filter((bl) => bl.status !== "draft")
        .map((bl) => ({
          id: bl.id, number: bl.vendorInvoiceNumber ? `${bl.billNumber} (${bl.vendorInvoiceNumber})` : bl.billNumber,
          party: bl.supplier.name, date: bl.billDate, dueDate: bl.dueDate, money: computeInvoiceMoney({ ...bl, dueDate: bl.dueDate ?? bl.billDate }, now),
          items: bl.items.map((it) => ({ lineNumber: it.lineNumber, partNumber: null, description: it.description, quantity: Number(it.quantity), unit: it.unit, unitPrice: Number(it.unitPrice), subtotal: Number(it.subtotal) })),
        }))
    );

    // ---- Margin per SO ----
    // Cost per SO, kept in three separate buckets so a margin is never presented
    // as more certain than it is (Tahap 7 audit):
    //   actual    — real vendor bills (booked, invoiced by the vendor)
    //   committed — a PO's own item value, only once it has left draft (sent/
    //               confirmed/received) and has no bill yet — a real commitment,
    //               just not invoiced
    //   draftOnly — a PO still in draft: not yet sent to any vendor, so not a
    //               commitment at all. Tracked but NEVER added into `cost` or
    //               `margin` below.
    // A PO combining several Sales Orders ("PO gabungan") splits its value
    // across them in proportion to each SO's own revenue — an estimate, not an
    // exact allocation, since the PO doesn't record which line belongs to which
    // SO; flagged via `costIsAllocated`.
    const activeBills = bills.filter((bl) => bl.status !== "draft");
    type CostBucket = { actual: number; committed: number; draftOnly: number; poCount: number; billCount: number; allocated: boolean };
    const costBySo = new Map<string, CostBucket>();
    const bucket = (soId: string) => {
      let c = costBySo.get(soId);
      if (!c) { c = { actual: 0, committed: 0, draftOnly: 0, poCount: 0, billCount: 0, allocated: false }; costBySo.set(soId, c); }
      return c;
    };
    const poSo = new Map(purchaseOrders.map((p) => [p.id, p.soId as string]));

    for (const po of purchaseOrders) {
      const poBills = activeBills.filter((bl) => bl.poId === po.id);
      const poValue = sum(po.items);
      const billedValue = poBills.reduce((t, bl) => t + Number(bl.totalAmount), 0);
      // Every SO this PO covers, weighted by that SO's own revenue (falls back
      // to an even split if none of the covered SOs carry a value).
      const covered = po.sources.length ? po.sources : [{ soId: po.soId as string, salesOrder: { items: [] as { subtotal: unknown }[] } }];
      const weights = covered.map((c) => Math.max(sum(c.salesOrder.items), 0));
      const totalWeight = weights.reduce((a, b) => a + b, 0);
      covered.forEach((c, i) => {
        if (!c.soId) return;
        const share = totalWeight > 0 ? weights[i] / totalWeight : 1 / covered.length;
        const b = bucket(c.soId);
        if (covered.length > 1) b.allocated = true;
        if (poBills.length) { b.actual += billedValue * share; b.billCount += poBills.length / covered.length; }
        else if (po.status === "draft") { b.draftOnly += poValue * share; }
        else { b.committed += poValue * share; }
        b.poCount += 1 / covered.length;
      });
    }
    for (const bl of activeBills) {
      if (bl.poId && poSo.has(bl.poId)) continue; // already attributed above via its PO
      const perSo = new Map<string, number>();
      for (const it of bl.items) {
        const so = it.soId ?? bl.soId;
        if (so) perSo.set(so, (perSo.get(so) ?? 0) + Number(it.subtotal));
      }
      for (const [so, cost] of perSo) { const b = bucket(so); b.actual += cost; b.billCount += 1; }
    }

    const marginRows = activeSo
      .map((s) => {
        const revenue = soValue(s);
        const c = costBySo.get(s.id);
        // A draft-only PO is not a real cost (see comment above) — a SO whose
        // only known cost is a draft estimate must show no margin, not a false
        // 100% margin from treating that unconfirmed cost as zero.
        const hasCost = !!c && (c.actual > 0 || c.committed > 0);
        const cost = hasCost ? c.actual + c.committed : null; // draftOnly deliberately excluded
        return {
          id: s.id, soNumber: s.soNumber, poNumber: s.poNumber, customer: s.customer.name, revenue,
          cost, poCount: c?.poCount ?? 0, billCount: c?.billCount ?? 0,
          costActual: c?.actual ?? 0, costCommitted: c?.committed ?? 0, costDraftOnly: c?.draftOnly ?? 0,
          costIsAllocated: c?.allocated ?? false,
          costIsFinal: !!c && c.actual > 0 && c.committed === 0, // fully billed, nothing left as a mere commitment
          margin: cost !== null ? revenue - cost : null,
          marginPct: cost !== null && revenue > 0 ? ((revenue - cost) / revenue) * 100 : null,
        };
      })
      .sort((a, b) => b.revenue - a.revenue);
    const withCost = marginRows.filter((r) => r.cost !== null);

    const access = await getAccess();
    const financeView = !!access && can(access.perms, ["finance"], "view");
    const emptyAging = { buckets: [], totalOutstanding: 0, overdueOutstanding: 0, byCustomer: [], invoices: [] };
    return NextResponse.json({
      limited: !financeView,
      pipeline: { funnel, customers, stalledRfqs, notDelivered, notInvoiced },
      aging: financeView ? aging : emptyAging,
      payables: financeView ? payables : emptyAging,
      margin: financeView
        ? {
            rows: marginRows,
            coveredCount: withCost.length,
            totalCount: marginRows.length,
            coveredRevenue: withCost.reduce((s, r) => s + r.revenue, 0),
            coveredCost: withCost.reduce((s, r) => s + (r.cost ?? 0), 0),
            draftOnlyCount: marginRows.filter((r) => r.cost === null && r.costDraftOnly > 0).length,
            allocatedCount: marginRows.filter((r) => r.costIsAllocated).length,
          }
        : { rows: [], coveredCount: 0, totalCount: 0, coveredRevenue: 0, coveredCost: 0, draftOnlyCount: 0, allocatedCount: 0 },
    });
  } catch (error) {
    console.error("GET /api/reports/sales error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
