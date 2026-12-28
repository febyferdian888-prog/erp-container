"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Stat, Stats } from "@/components/stat";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { Tabs } from "@/components/ui/tabs";
import { Fact, joined, useParam, WorkPage } from "@/components/work";
import { daysPast, dueText, rupiah, rupiahShort, tanggal } from "@/lib/format";
import { useLast, useRecords } from "@/lib/records";
import { SalesPanel } from "./sales-panel";

interface Doc {
  id: string;
  number: string;
  customer: string;
  dueDate: string | null;
  value?: number;
  href: string;
}

interface Summary {
  scope: { companies: { id: string; name: string }[]; selectedCompanyId: string | null };
  summary: { activeOrders: Total; overdueReceivables: Total; pendingDeliveries: { count: number }; activeWork: { count: number } };
  finance: { receivablesOutstanding: number; payablesOutstanding: number; draftInvoices: Total };
  followUp: { sales: Doc[]; deliveries: Doc[]; payments: Doc[] };
  director: {
    pendingApprovals: { id: string; documentLabel: string | null; amount: number; requestedByName: string | null; createdAt: string; href: string }[];
    pendingApprovalsCount: number;
    overdueFollowUps: { id: string; number: string; customer: string; nextFollowUpAt: string; href: string }[];
    overdueFollowUpsCount: number;
    atRiskProjects: { id: string; projectNumber: string; projectName: string; margin: number | null; overBudget: number }[];
    atRiskProjectsCount: number;
    pipeline: { weightedValue: number; openCount: number };
    apDueSoon: { id: string; number: string; supplier: string; dueDate: string; value: number; href: string }[];
    apDueSoonCount: number;
    apDueSoonValue: number;
  };
}

interface Total { count: number; value: number }

interface Line {
  id: string;
  href: string;
  number: string;
  who: string;
  meta?: string;
  value?: React.ReactNode;
  note?: string;
  late?: boolean;
}

interface Pile {
  key: string;
  label: string;
  count: number;
  lines: Line[];
  all: { label: string; href: string };
  empty: string;
}

const due = (d: Doc): Pick<Line, "note" | "late"> => ({ note: d.dueDate ? joined(dueText(d.dueDate), tanggal(d.dueDate)) : "No date", late: !!d.dueDate && daysPast(d.dueDate) > 0 });

function pilesOf({ summary, followUp, director }: Summary): Pile[] {
  const always: Pile[] = [
    {
      key: "piutang", label: "Overdue invoices", count: summary.overdueReceivables.count, all: { label: "Open Collections", href: "/finance/collections?state=overdue" },
      empty: "No invoices are overdue.",
      lines: followUp.payments.map((d) => ({ id: d.id, href: d.href, number: d.number, who: d.customer, value: rupiah(d.value), ...due(d) })),
    },
    {
      key: "kirim", label: "Late deliveries", count: summary.pendingDeliveries.count, all: { label: "Open Delivery orders", href: "/sales/delivery" },
      empty: "All delivery orders are on schedule.",
      lines: followUp.deliveries.map((d) => ({ id: d.id, href: d.href, number: d.number, who: d.customer, ...due(d) })),
    },
    {
      key: "pesanan", label: "Open orders", count: summary.activeOrders.count, all: { label: "Open Sales Orders", href: "/sales/orders?status=active" },
      empty: "No orders are in progress.",
      lines: followUp.sales.map((d) => ({ id: d.id, href: d.href, number: d.number, who: d.customer, value: rupiah(d.value), ...due(d), ...(d.dueDate ? {} : { note: "Delivery date not set" }) })),
    },
  ];
  const sometimes: Pile[] = [
    {
      key: "persetujuan", label: "Waiting for approval", count: director.pendingApprovalsCount, all: { label: "Open Approvals", href: "/approvals" }, empty: "",
      lines: director.pendingApprovals.map((a) => ({ id: a.id, href: a.href, number: a.documentLabel ?? "Document", who: "", meta: a.requestedByName ? `Requested ${a.requestedByName}` : undefined, value: rupiah(a.amount), note: `Since ${tanggal(a.createdAt)}` })),
    },
    {
      key: "janji", label: "Late collection follow-ups", count: director.overdueFollowUpsCount, all: { label: "Open Collections", href: "/finance/collections" }, empty: "",
      lines: director.overdueFollowUps.map((f) => ({ id: f.id, href: f.href, number: f.number, who: f.customer, note: joined(dueText(f.nextFollowUpAt), tanggal(f.nextFollowUpAt)), late: true })),
    },
    {
      key: "utang", label: "Payables due in the next 7 days", count: director.apDueSoonCount, all: { label: "Open Vendor bills", href: "/supply-chain/bills" }, empty: "",
      lines: director.apDueSoon.map((b) => ({ id: b.id, href: b.href, number: b.number, who: b.supplier, value: rupiah(b.value), note: joined(dueText(b.dueDate), tanggal(b.dueDate)) })),
    },
    {
      key: "proyek", label: "Projects at risk of a loss", count: director.atRiskProjectsCount, all: { label: "Open Projects", href: "/operational/projects" }, empty: "",
      lines: director.atRiskProjects.map((p) => ({ id: p.id, href: `/operational/projects/${p.id}`, number: p.projectNumber, who: p.projectName, value: rupiah(p.margin !== null && p.margin < 0 ? p.margin : p.overBudget), note: p.margin !== null && p.margin < 0 ? "Expected loss" : "Over budget", late: true })),
    },
  ];
  return [...always, ...sometimes.filter((p) => p.count > 0)];
}

export default function DashboardPage() {
  const [company, setCompany] = useParam("company");
  const answer = useRecords<Summary>(`/api/reports/dashboard${company ? `?companyId=${company}` : ""}`);
  const data = useLast(answer.data);

  return (
    <WorkPage
      title="Business summary"
      tools={data && data.scope.companies.length > 1 && (
        <Select className="w-auto" aria-label="Company" value={company} onChange={(e) => setCompany(e.target.value)}>
          <option value="">All companies</option>
          {data.scope.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      )}
    >
      {!data && (answer.error ? <section className="panel mb-3.5"><ErrorState text={answer.error} onRetry={answer.reload} /></section> : <div className="counts" role="status" aria-label="Loading figures">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="count"><Skeleton className="h-3.5 w-28" /><Skeleton className="my-1.5 h-6 w-20" /><Skeleton className="h-3 w-24" /></div>)}</div>)}
      {data && <Position of={data} />}
      <SalesPanel company={company} />
      {data && <Attention piles={pilesOf(data)} />}
    </WorkPage>
  );
}

function Position({ of: { summary, finance, director } }: { of: Summary }) {
  const { overdueReceivables: late } = summary;
  return (
    <Stats>
      <Stat label="Open orders" value={summary.activeOrders.count} sub={rupiahShort(summary.activeOrders.value)} href="/sales/orders?status=active" />
      <Stat label="Open pipeline" value={director.pipeline.openCount} sub={`${rupiahShort(director.pipeline.weightedValue)} expected to close`} href="/sales/pipeline" />
      <Stat label="Customer receivables" value={rupiahShort(finance.receivablesOutstanding)} sub={late.count ? <span className="text-danger">{rupiahShort(late.value)} overdue</span> : "Nothing is overdue"} href="/finance/collections" />
      <Stat label="Vendor payables" value={rupiahShort(finance.payablesOutstanding)} sub={director.apDueSoonCount ? `${rupiahShort(director.apDueSoonValue)} due in the next 7 days` : "Nothing is due in the next 7 days"} href="/supply-chain/bills" />
      <Stat label="Projects in progress" value={summary.activeWork.count} sub={director.atRiskProjectsCount ? <span className="text-danger">{director.atRiskProjectsCount} at risk of a loss</span> : "Including projects on hold"} href="/operational/projects" />
      {finance.draftInvoices.count > 0 && <Stat label="Draft invoices" value={finance.draftInvoices.count} sub={`${rupiahShort(finance.draftInvoices.value)}, not in receivables yet`} href="/finance/invoices?f=draft" />}
    </Stats>
  );
}

function Attention({ piles }: { piles: Pile[] }) {
  const [tab, setTab] = useParam("tab", piles.map((p) => p.key));
  const pile = piles.find((p) => p.key === tab) ?? piles[0];
  return (
    <section className="panel" aria-labelledby="attention">
      <div className="panel-head border-b-0 pb-1"><h2 id="attention" className="panel-title">Needs follow-up</h2></div>
      <Tabs label="Items that need follow-up" value={pile.key} onChange={setTab} tabs={piles.map(({ key, label, count }) => ({ key, label, count }))}>
        {pile.lines.length === 0 ? <EmptyState title={pile.empty} /> : (
          <>
            <ul className="tasks">
              {pile.lines.map((l) => (
                <li key={l.id} className="task">
                  <div className="min-w-0">
                    <p className="task-title"><Link className="link" href={l.href}>{l.number}</Link> {l.who}</p>
                    {l.meta && <p className="task-meta">{l.meta}</p>}
                  </div>
                  <Fact value={l.value} note={l.note} tone={l.late ? "danger" : undefined} />
                </li>
              ))}
            </ul>
            <div className="panel-foot">
              <Button asChild variant="ghost"><Link href={pile.all.href}>{pile.all.label}{pile.count > pile.lines.length && `, ${pile.count - pile.lines.length} more`}<ArrowRight aria-hidden="true" /></Link></Button>
            </div>
          </>
        )}
      </Tabs>
    </section>
  );
}
