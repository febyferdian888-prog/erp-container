"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { TrendChart } from "@/components/chart/trend-chart";
import { Stat, Stats } from "@/components/stat";
import { Select } from "@/components/ui/input";
import { SheetSkeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { useParam, WorkPage } from "@/components/work";
import { counted, addDays, isoDate, nominal, rupiah, rupiahShort, tanggal } from "@/lib/format";
import { useRecords } from "@/lib/records";

interface Week {
  weekStart: string;
  receiptsBase: number;
  receiptsDelayed: number;
  payments: number;
  endingBalanceBase: number;
  endingBalanceDelayed: number;
}

interface Projection {
  company: { id: string; name: string };
  companies: { id: string; name: string }[];
  asOf: string;
  openingBalance: number;
  delayDays: number;
  weeks: Week[];
  later: { receipts: number; receiptCount: number; payments: number; paymentCount: number };
  unscheduled: { poCommitmentNotBilled: number; poCount: number; poDraftNotCommitted: number; poDraftCount: number };
  unconfirmedOverdue: { value: number; count: number };
  sources: {
    receipts: { id: string; invoiceNumber: string; customer: string; dueDate: string; amount: number; weekBase: number }[];
    payments: { id: string; billNumber: string; supplier: string; dueDate: string; amount: number; week: number }[];
  };
}

const short = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const long = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const from = (w: Week) => short.format(new Date(w.weekStart));
const span = (w: Week) => `${from(w)} to ${long.format(new Date(addDays(isoDate(w.weekStart), 6)))}`;
const total = (weeks: Week[], of: "receiptsBase" | "payments") => weeks.reduce((sum, w) => sum + w[of], 0);

export default function CashProjectionPage() {
  const [company, setCompany] = useParam("company");
  const { data, error, reload } = useRecords<Projection>(`/api/finance/cash-projection${company ? `?companyId=${company}` : ""}`);

  return (
    <WorkPage
      title="Cash projection"
      sub="Expected cash and bank balance for the next 13 weeks, from unpaid invoices and vendor bills."
      tools={data && data.companies.length > 1 && (
        <Select className="w-auto" aria-label="Company" value={data.company.id} onChange={(e) => setCompany(e.target.value)}>
          {data.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      )}
    >
      {!data && (error ? <ErrorState text={error} onRetry={reload} /> : <SheetSkeleton />)}
      {data && <Outlook of={data} />}
    </WorkPage>
  );
}

function Outlook({ of }: { of: Projection }) {
  const { weeks, delayDays, later, unscheduled, unconfirmedOverdue, sources } = of;
  const last = weeks[weeks.length - 1];
  const short1 = weeks.find((w) => w.endingBalanceBase < 0);
  const short2 = weeks.find((w) => w.endingBalanceDelayed < 0);

  return (
    <>
      {(short1 ?? short2) && (
        <p className="note mb-3" data-tone={short1 ? "danger" : "warning"} role="alert">
          <span>
            {short1
              ? `The balance is expected to go negative from the week of ${from(short1)}, even if every customer pays on time.`
              : `If customers pay ${counted(delayDays, "day")} late, the balance goes negative from the week of ${from(short2!)}.`}
          </span>
        </p>
      )}
      {unconfirmedOverdue.count > 0 && (
        <p className="note mb-3" data-tone="warning">
          <span>
            {counted(unconfirmedOverdue.count, "invoice")} worth {rupiah(unconfirmedOverdue.value)} past due with no promise to pay. The amount is counted in this week, although it may not arrive. <Link className="link" href="/finance/collections?state=overdue">Follow up in Collections</Link>
          </span>
        </p>
      )}

      <Stats>
        <Stat label="Cash and bank balance today" value={rupiahShort(of.openingBalance)} sub="From posted journals" tone={of.openingBalance < 0 ? "danger" : undefined} />
        <Stat label="Cash in, 13 weeks" value={rupiahShort(total(weeks, "receiptsBase"))} sub={`${counted(sources.receipts.length, "unpaid invoice")}`} />
        <Stat label="Cash out, 13 weeks" value={rupiahShort(total(weeks, "payments"))} sub={`${counted(sources.payments.length, "vendor bill")}`} />
        <Stat label="Balance at the end of week 13" value={rupiahShort(last.endingBalanceBase)} sub={`If customers pay ${counted(delayDays, "day")} late: ${rupiahShort(last.endingBalanceDelayed)}`} tone={last.endingBalanceBase < 0 ? "danger" : undefined} />
      </Stats>

      <section className="panel" aria-labelledby="chart">
        <div className="panel-head"><h2 id="chart" className="panel-title">Expected balance at the end of each week</h2></div>
        <div className="panel-body">
          <TrendChart
            label="Expected balance at the end of each week"
            kind="line"
            points={weeks.map((w) => ({ short: from(w), name: span(w) }))}
            series={[
              { label: "Everyone pays on time", values: weeks.map((w) => w.endingBalanceBase), color: 1 },
              { label: `Customers pay ${counted(delayDays, "day")} late`, values: weeks.map((w) => w.endingBalanceDelayed), color: 2 },
            ]}
            format={rupiah}
            tick={rupiahShort}
          />
        </div>
      </section>

      <WeekTable of={of} />

      <section className="panel" aria-labelledby="scope">
        <div className="panel-head"><h2 id="scope" className="panel-title">What is counted and what is not</h2></div>
        <div className="panel-body split">
          <div>
            <h3 className="sec-title">Counted</h3>
            <ul className="points">
              <li>Issued invoices and vendor bills, at the amount still unpaid. Drafts are left out.</li>
              <li>PPh withheld by customers is already deducted, because that money never reaches the bank account.</li>
              <li>Past due amounts are placed in this week. Documents without a due date are assumed due 30 days after their date.</li>
            </ul>
          </div>
          <div>
            <h3 className="sec-title">Not counted</h3>
            <ul className="points">
              <li>Salaries and routine costs such as rent and electricity, because their schedule is not recorded in this app.</li>
              {unscheduled.poCount > 0 && <li>{counted(unscheduled.poCount, "Purchase Order")} worth {rupiah(unscheduled.poCommitmentNotBilled)} already sent to vendors but not billed yet.</li>}
              {unscheduled.poDraftCount > 0 && <li>{counted(unscheduled.poDraftCount, "Purchase Order")} worth {rupiah(unscheduled.poDraftNotCommitted)} still in Draft.</li>}
              {later.receiptCount > 0 && <li>{counted(later.receiptCount, "invoice")} worth {rupiah(later.receipts)} due after week 13.</li>}
              {later.paymentCount > 0 && <li>{counted(later.paymentCount, "vendor bill")} worth {rupiah(later.payments)} due after week 13.</li>}
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}

function WeekTable({ of: { weeks, delayDays, sources } }: { of: Projection }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <section className="panel" aria-labelledby="weeks">
      <div className="panel-head">
        <div>
          <h2 id="weeks" className="panel-title">Details by week</h2>
          <p className="panel-note">Open a week to see the invoices and bills behind its figures.</p>
        </div>
      </div>
      <div className="lines-wrap flush">
        <table className="lines">
          <thead>
            <tr>
              <th scope="col">Week</th><th scope="col" className="num">Cash in (Rp)</th><th scope="col" className="num">Cash out (Rp)</th><th scope="col" className="num">Closing balance (Rp)</th>
              <th scope="col" className="num">Cash in if {counted(delayDays, "day")} late (Rp)</th><th scope="col" className="num">Closing balance if late (Rp)</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w, i) => {
              const inflow = sources.receipts.filter((r) => r.weekBase === i);
              const outflow = sources.payments.filter((p) => p.week === i);
              const any = inflow.length + outflow.length > 0;
              return (
                <Fragment key={w.weekStart}>
                  <tr>
                    <td data-label="Week">
                      <p className="cell">
                        {any ? <button type="button" className="opener whitespace-nowrap" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}><ChevronRight aria-hidden="true" />{span(w)}</button> : <span className="opener whitespace-nowrap">{span(w)}</span>}
                      </p>
                    </td>
                    <Money label="Cash in (Rp)" value={w.receiptsBase} />
                    <Money label="Cash out (Rp)" value={w.payments} />
                    <Money label="Closing balance (Rp)" value={w.endingBalanceBase} strong />
                    <Money label="Cash in if late (Rp)" value={w.receiptsDelayed} />
                    <Money label="Balance if late (Rp)" value={w.endingBalanceDelayed} strong />
                  </tr>
                  {open === i && (
                    <tr>
                      <td colSpan={6} className="full">
                        <ul className="behind">
                          {inflow.map((r) => <li key={r.id}><span><Link className="link" href={`/finance/invoices/${r.id}`}>{r.invoiceNumber}</Link> {r.customer}</span><span className="text-ink-2">Due date {tanggal(r.dueDate)}</span><span className="num">{rupiah(r.amount)}</span></li>)}
                          {outflow.map((p) => <li key={p.id}><span><Link className="link" href={`/supply-chain/bills/${p.id}`}>{p.billNumber}</Link> {p.supplier}</span><span className="text-ink-2">Due date {tanggal(p.dueDate)}</span><span className="num">{rupiah(-p.amount)}</span></li>)}
                        </ul>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Money({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return <td data-label={label} className="num"><p className={`cell ${strong ? "strong" : ""} ${value < 0 ? "text-danger" : value ? "" : "text-ink-3"}`}>{nominal(value)}</p></td>;
}
