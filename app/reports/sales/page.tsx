"use client";

import Link from "next/link";
import { BarList } from "@/components/chart/bar-list";
import type { Column } from "@/components/data-view/types";
import { ReportTable } from "@/components/report-table";
import { TableSkeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { Tabs } from "@/components/ui/tabs";
import { useParam, WorkPage } from "@/components/work";
import { rupiah, tanggal } from "@/lib/format";
import { useRecords } from "@/lib/records";
import { Aging, type AgingData } from "./aging";
import { Margin, type MarginData } from "./margin";

interface Customer {
  name: string;
  soCount: number;
  soValue: number;
  invoicedNet: number;
  invoicedTax: number;
  invoiced: number;
  paid: number;
}

interface Order {
  id: string;
  soNumber: string;
  poNumber: string;
  customer: string;
  value: number;
  date: string;
}

interface Report {
  /** True for roles without access to finance: only the first tab is filled in. */
  limited: boolean;
  pipeline: {
    funnel: { key: string; label: string; count: number; value: number | null }[];
    customers: Customer[];
    stalledRfqs: { id: string; number: string; customer: string; date: string }[];
    notDelivered: Order[];
    notInvoiced: Order[];
  };
  aging: AgingData;
  payables: AgingData;
  margin: MarginData;
}

const TABS = [
  { key: "alur", label: "From RFQ to paid" },
  { key: "piutang", label: "Receivables aging" },
  { key: "utang", label: "Payables aging" },
  { key: "margin", label: "Margin" },
];

export default function SalesReportPage() {
  const { data, error, reload } = useRecords<Report>("/api/reports/sales");
  const tabs = data?.limited ? TABS.slice(0, 1) : TABS;
  const [tab, setTab] = useParam("tab", tabs.map((t) => t.key));

  return (
    <WorkPage title="Sales report" sub="As of today, calculated from every recorded document.">
      <Tabs label="Report" tabs={tabs} value={tab} onChange={setTab}>
        <div className="under-tabs">
          {!data && <section className="panel">{error ? <ErrorState text={error} onRetry={reload} /> : <TableSkeleton rows={10} cols={5} />}</section>}
          {data && tab === "alur" && <Flow of={data.pipeline} />}
          {data && tab === "piutang" && <Aging key="piutang" kind="piutang" of={data.aging} />}
          {data && tab === "utang" && <Aging key="utang" kind="utang" of={data.payables} />}
          {data && tab === "margin" && <Margin of={data.margin} />}
        </div>
      </Tabs>
    </WorkPage>
  );
}

const CUSTOMERS: Column<Customer>[] = [
  { key: "nama", label: "Customer", value: (c) => c.name },
  { key: "so", label: "Sales Orders", kind: "number", value: (c) => c.soCount, sum: true },
  { key: "nilai", label: "Sales Order value", kind: "money", value: (c) => c.soValue, sum: true },
  { key: "tagih", label: "Invoiced", kind: "money", value: (c) => c.invoicedNet, sum: true },
  { key: "ppn", label: "PPN", kind: "money", value: (c) => c.invoicedTax, sum: true },
  { key: "total", label: "Invoiced + PPN", kind: "money", value: (c) => c.invoiced, sum: true },
  { key: "bayar", label: "Paid", kind: "money", value: (c) => c.paid, sum: true },
  { key: "sisa", label: "Unpaid", kind: "money", value: (c) => Math.max(c.invoiced - c.paid, 0), sum: true },
];

function Flow({ of }: { of: Report["pipeline"] }) {
  const orders = (rows: Order[]) => rows.map((r) => ({ id: r.id, href: `/sales/orders/${r.id}`, number: r.soNumber, who: r.customer, date: r.date, value: r.value }));
  const held: Held[] = [
    { key: "rfq", label: "RFQs without a quotation", docs: of.stalledRfqs.map((r) => ({ id: r.id, href: `/sales/rfq/${r.id}`, number: r.number, who: r.customer, date: r.date, value: null })) },
    { key: "kirim", label: "Sales Orders not delivered", docs: orders(of.notDelivered) },
    { key: "tagih", label: "Delivered, no invoice yet", docs: orders(of.notInvoiced) },
  ];
  return (
    <>
      <div className="duo">
        <section className="panel" aria-labelledby="flow">
          <div className="panel-head">
            <div>
              <h2 id="flow" className="panel-title">Number of documents at each stage</h2>
              <p className="panel-note">All values before PPN.</p>
            </div>
          </div>
          <div className="panel-body"><BarList format={String} rows={of.funnel.map((f) => ({ key: f.key, label: f.label, value: f.count, note: f.value === null ? undefined : rupiah(f.value) }))} /></div>
        </section>
        <Waiting of={held} />
      </div>
      <ReportTable
        title="By customer"
        note="Paid includes PPN and PPh 23 withheld by customers, so unpaid is invoiced + PPN less paid."
        columns={CUSTOMERS}
        rows={of.customers}
        keyOf={(c) => c.name}
        empty="No Sales Orders or invoices yet."
      />
    </>
  );
}

interface Held {
  key: string;
  label: string;
  docs: { id: string; href: string; number: string; who: string; date: string; value: number | null }[];
}

function Waiting({ of }: { of: Held[] }) {
  return (
    <section className="panel" aria-labelledby="held">
      <div className="panel-head">
        <div>
          <h2 id="held" className="panel-title">Held up before the next stage</h2>
          <p className="panel-note">Open a row to see its documents.</p>
        </div>
      </div>
      {of.map(({ key, label, docs }) => {
        const value = docs.reduce((sum, d) => sum + (d.value ?? 0), 0);
        const line = <><span className="held-count">{docs.length}</span><span className="held-name">{label}</span><span className="held-value">{value > 0 && rupiah(value)}</span></>;
        if (!docs.length) return <div key={key} className="held" data-none="">{line}</div>;
        return (
          <details key={key}>
            <summary className="held">{line}</summary>
            <ul className="behind held-docs">
              {docs.map((d) => <li key={d.id}><span><Link className="link" href={d.href}>{d.number}</Link> {d.who}</span><span className="text-ink-2">{tanggal(d.date)}</span><span className="num">{d.value !== null && rupiah(d.value)}</span></li>)}
            </ul>
          </details>
        );
      })}
    </section>
  );
}
