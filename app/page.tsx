"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { usePermissions } from "@/components/permissions";
import { AppLink } from "@/components/shell/app-shell";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/status-badge";
import { isPast } from "@/lib/due";
import { counted, rupiahShort } from "@/lib/format";
import { visibleApps } from "@/lib/navigation";
import { can, type Permissions } from "@/lib/rbac-shared";
import { useRecords } from "@/lib/records";
import { usePageTitle } from "@/lib/use-page-title";

interface Work {
  count: number;
  label: string;
  note?: string;
  late?: string;
  href: string;
}

interface SalesWork { quotations: { followUpOverdue: boolean }[]; quotationValue: number; delivery: { late: boolean }[]; deliveryItems: number; debt: unknown[]; invoicing: unknown[]; invoicingValue: number }
interface StoreWork { request: unknown[]; ready: unknown[]; deliveries: { status: string }[]; low: unknown[] }
interface FinanceWork { vendorBills: unknown[]; vendorBillTotal: number; vendorBillOverdueCount: number; overdueInvoiceCount: number; overdueInvoiceTotal: number }
interface PurchasingWork { invoicing: unknown[]; goods: { deliveryDate: string | null }[]; goodsItems: number; grWaiting: number }

export default function Home() {
  usePageTitle("Home");
  const { me } = usePermissions();
  const apps = visibleApps(me?.perms ?? null);

  return (
    <div className="home">
      <h1 className="sr-only">Home</h1>
      <nav className="home-apps" aria-label="Apps">
        {apps.map((app) => <AppLink key={app.key} app={app} size={64} />)}
      </nav>
      {me && <WorkList perms={me.perms} />}
    </div>
  );
}

function WorkList({ perms }: { perms: Permissions }) {
  const view = (area: Parameters<typeof can>[1]) => can(perms, area, "view");
  const approvals = useRecords<{ approvals: { canDecide: boolean }[] }>("/api/approvals?status=pending");
  const sales = useRecords<SalesWork>(view(["sales"]) ? "/api/sales/outstanding" : null);
  const queue = useRecords<unknown[]>(view(["purchasing"]) ? "/api/sales-orders/procurement-queue" : null);
  const store = useRecords<StoreWork>(can(perms, ["warehouse"], "edit") ? "/api/warehouse/work" : null);
  const claims = useRecords<{ status: string }[]>(view(["purchasing"]) ? "/api/supplier-claims" : null);
  const purchasing = useRecords<PurchasingWork>(view(["purchasing", "warehouse"]) ? "/api/purchase-orders/scm-summary" : null);
  const finance = useRecords<FinanceWork>(view(["finance"]) ? "/api/finance/tasks" : null);
  const reports = useRecords<unknown[]>(view(["finance"]) ? "/api/payment-reports?status=pending" : null);

  const all = [approvals, sales, store, queue, claims, purchasing, finance, reports];
  const work: Work[] = [];

  if (approvals.data) {
    const mine = approvals.data.approvals.filter((a) => a.canDecide).length;
    work.push(
      { count: mine, label: "Documents awaiting your decision", href: "/approvals" },
      { count: approvals.data.approvals.length - mine, label: "Documents awaiting approval by another role", href: "/approvals" },
    );
  }
  if (sales.data) {
    const d = sales.data;
    const late = d.delivery.filter((x) => x.late).length;
    const stale = d.quotations.filter((x) => x.followUpOverdue).length;
    work.push(
      { count: d.quotations.length, label: "Quotations awaiting a customer answer", note: rupiahShort(d.quotationValue), late: stale ? `${stale} past the follow-up date` : undefined, href: "/sales?tab=quote" },
      { count: d.delivery.length, label: "Orders not fully delivered", note: `${counted(d.deliveryItems, "item")}`, late: late ? `${late} past the delivery date` : undefined, href: "/sales?tab=delivery" },
      { count: d.debt.length, label: "Back orders owed to customers", href: "/sales?tab=debt" },
      { count: d.invoicing.length, label: "Orders not invoiced yet", note: rupiahShort(d.invoicingValue), href: "/sales?tab=invoice" },
    );
  }
  if (store.data) {
    const d = store.data;
    const drafts = d.deliveries.filter((x) => x.status === "draft").length;
    work.push(
      { count: d.request.length, label: "Sales Orders with goods to request", href: "/warehouse?tab=request" },
      { count: d.ready.length + drafts, label: "Shipments ready to leave", href: "/warehouse?tab=ship" },
      { count: d.deliveries.length - drafts, label: "Delivery orders the customer has not signed", href: "/warehouse?tab=sign" },
      { count: d.low.length, label: "Items at or below their minimum stock", href: "/warehouse?tab=low" },
    );
  }
  if (claims.data) work.push({ count: claims.data.filter((c) => c.status === "open" || c.status === "returned").length, label: "Vendor claims to settle", href: "/supply-chain/claims" });
  if (queue.data) work.push({ count: queue.data.length, label: "Sales Orders with items still to buy", href: "/supply-chain?tab=order" });
  if (purchasing.data) {
    const d = purchasing.data;
    const late = d.goods.filter((g) => isPast(g.deliveryDate)).length;
    work.push(
      { count: d.goods.length, label: "Purchase Orders awaiting goods", note: `${counted(d.goodsItems, "item")}`, late: late ? `${late} past the delivery date` : undefined, href: view(["purchasing"]) ? "/supply-chain?tab=goods" : "/warehouse?tab=goods" },
      ...(view(["purchasing"]) ? [{ count: d.invoicing.length, label: "Purchase Orders with bills not recorded", href: "/supply-chain?tab=billing" }] : []),
    );
  }
  if (finance.data) {
    const d = finance.data;
    work.push(
      { count: d.overdueInvoiceCount, label: "Overdue customer invoices", note: rupiahShort(d.overdueInvoiceTotal), href: "/finance/collections?state=overdue" },
      { count: d.vendorBills.length, label: "Unpaid vendor bills", note: rupiahShort(d.vendorBillTotal), late: d.vendorBillOverdueCount ? `${d.vendorBillOverdueCount} overdue` : undefined, href: "/finance?tab=bills" },
    );
  }
  if (reports.data) work.push({ count: reports.data.length, label: "Customer payment reports to check", href: "/finance?tab=reports" });

  const open = work.filter((w) => w.count > 0);
  const loading = all.some((s) => s.loading);
  const failed = all.filter((s) => s.error && !s.data);

  return (
    <section className="panel mt-8" aria-labelledby="work-title" aria-busy={loading}>
      <div className="panel-head"><h2 id="work-title" className="panel-title">Waiting for action</h2></div>
      {open.map((w) => (
        <Link key={w.label} href={w.href} className="work">
          <span className="work-count">{w.count}</span>
          <span className="work-label">{w.label}{w.late && <Badge tone="danger">{w.late}</Badge>}</span>
          <span className="work-note">{w.note}</span>
          <ChevronRight size={16} className="text-ink-3" aria-hidden="true" />
        </Link>
      ))}
      {loading && [0, 1, 2].slice(open.length ? 2 : 0).map((i) => (
        <div key={i} className="work"><Skeleton className="ml-auto h-5 w-7" /><Skeleton className="h-4 w-72 max-w-full" /></div>
      ))}
      {!loading && failed.length > 0 && <ErrorState text={failed[0].error!} onRetry={() => failed.forEach((s) => s.reload())} />}
      {!loading && !failed.length && open.length === 0 && <EmptyState title="Nothing is waiting" text="Quotations, orders, purchases, and bills that need action will appear here." />}
    </section>
  );
}
