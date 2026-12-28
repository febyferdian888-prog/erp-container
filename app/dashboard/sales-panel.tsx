"use client";

import { useState } from "react";
import { ChartColumn, Table2 } from "lucide-react";
import { BarList } from "@/components/chart/bar-list";
import { TrendChart } from "@/components/chart/trend-chart";
import { Select } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { useParam } from "@/components/work";
import { counted, jumlah, nominal, rupiah, rupiahShort } from "@/lib/format";
import { useLast, useRecords } from "@/lib/records";
import { cn } from "@/lib/utils";

interface Performance {
  view: "monthly" | "yearly";
  year: number;
  years: number[];
  buckets: { key: number; revenue: number; invoiceCount: number; orders: number; orderCount: number; previousRevenue: number | null }[];
  totals: { revenue: number; invoiceCount: number; orders: number; orderCount: number; averageInvoice: number; growthVsPrevious: number | null; previousYear: number | null; comparedMonths: number | null };
  topCustomers: { name: string; revenue: number; share: number }[];
}

const ALL = "semua";
const month = (i: number, size: "short" | "long") => new Intl.DateTimeFormat("en-GB", { month: size }).format(new Date(2026, i, 1));

/** Invoiced sales against orders received, per month of one year or per year. */
export function SalesPanel({ company }: { company: string }) {
  const [year, setYear] = useParam("tahun");
  const [table, setTable] = useState(false);
  const query = new URLSearchParams(year === ALL ? { view: "yearly" } : { view: "monthly", year });
  if (company) query.set("companyId", company);
  const answer = useRecords<Performance>(`/api/reports/sales-performance?${query}`);
  const data = useLast(answer.data);

  if (!data) {
    return (
      <section className="panel" aria-label="Sales">
        {answer.error ? <ErrorState text={answer.error} onRetry={answer.reload} /> : <div className="panel-body grid gap-4"><Skeleton className="h-6 w-40" /><Skeleton className="h-64 w-full" /></div>}
      </section>
    );
  }

  const { buckets, totals, topCustomers } = data;
  const monthly = data.view === "monthly";
  const growth = totals.growthVsPrevious;
  const name = (key: number) => (monthly ? `${month(key, "long")} ${data.year}` : `Year ${key}`);

  return (
    <section className="panel" aria-labelledby="sales-title">
      <div className="panel-head">
        <div>
          <h2 id="sales-title" className="panel-title">Sales</h2>
          <p className="panel-note">Revenue is invoices already issued, before PPN. Orders received is the value of customer POs.</p>
        </div>
        <div className="page-tools">
          <Select className="w-auto" aria-label="Sales year" value={monthly ? String(data.year) : ALL} onChange={(e) => setYear(e.target.value)}>
            {[...data.years].reverse().map((y) => <option key={y} value={y}>Year {y}</option>)}
            <option value={ALL}>All years</option>
          </Select>
          <div className="seg" role="group" aria-label="Display type">
            <button type="button" aria-label="Chart" title="Chart" aria-pressed={!table} onClick={() => setTable(false)}><ChartColumn aria-hidden="true" /></button>
            <button type="button" aria-label="Table" title="Table" aria-pressed={table} onClick={() => setTable(true)}><Table2 aria-hidden="true" /></button>
          </div>
        </div>
      </div>

      {totals.invoiceCount + totals.orderCount === 0 ? (
        <EmptyState title="No sales yet" text="Revenue appears after the first invoice is issued, and orders received after the first Sales Order is created." />
      ) : (
        <div className={cn("sales", !answer.data && "is-stale")} aria-busy={!answer.data}>
          <div className="kpis">
            <Kpi label="Revenue" value={rupiahShort(totals.revenue)} hint={growth === null ? counted(totals.invoiceCount, "invoice") : `${growth < 0 ? "Down" : "Up"} ${jumlah(Math.abs(growth))}% from the same ${counted(totals.comparedMonths ?? 0, "month")} of ${totals.previousYear}`} />
            <Kpi label="Orders received" value={rupiahShort(totals.orders)} hint={`${counted(totals.orderCount, "Sales Order")}`} />
            <Kpi label="Average per invoice" value={rupiahShort(totals.averageInvoice)} hint={counted(totals.invoiceCount, "invoice")} />
          </div>
          <div className="sales-body">
            <div className="min-w-0">
              {table ? (
                <div className="overflow-x-auto">
                  <table className="plain">
                    <thead><tr><th scope="col">{monthly ? "Month" : "Year"}</th><th scope="col" className="num">Revenue (Rp)</th><th scope="col" className="num">Invoice</th><th scope="col" className="num">Orders received (Rp)</th><th scope="col" className="num">Sales Orders</th>{monthly && <th scope="col" className="num">Revenue {data.year - 1} (Rp)</th>}</tr></thead>
                    <tbody>
                      {buckets.map((b) => (
                        <tr key={b.key}><td>{monthly ? month(b.key, "long") : b.key}</td><td className="num">{nominal(b.revenue)}</td><td className="num">{b.invoiceCount}</td><td className="num">{nominal(b.orders)}</td><td className="num">{b.orderCount}</td>{monthly && <td className="num">{nominal(b.previousRevenue)}</td>}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <TrendChart
                  label={`Revenue and orders received ${monthly ? `by month in ${data.year}` : "by year"}`}
                  kind="bar"
                  points={buckets.map((b) => ({ short: monthly ? month(b.key, "short") : String(b.key), name: name(b.key) }))}
                  series={[
                    { label: "Revenue", values: buckets.map((b) => b.revenue), color: 1 },
                    { label: "Orders received", values: buckets.map((b) => b.orders), color: 2 },
                  ]}
                  format={rupiah}
                  tick={rupiahShort}
                  height={320}
                />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="sec-title mb-3">Top customers</h3>
              {topCustomers.length ? <BarList format={rupiahShort} rows={topCustomers.map((c) => ({ key: c.name, label: c.name, value: c.revenue, note: `${jumlah(c.share)}% of revenue` }))} /> : <p className="sec-note">No invoices were issued in this period.</p>}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return <div className="kpi"><span className="kpi-label">{label}</span><span className="kpi-value">{value}</span><span className="kpi-hint">{hint}</span></div>;
}
