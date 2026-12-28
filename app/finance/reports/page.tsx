"use client";

import { useState } from "react";
import { Input, Select } from "@/components/ui/input";
import { TableSkeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { Tabs } from "@/components/ui/tabs";
import { useParam, WorkPage } from "@/components/work";
import { isoDate } from "@/lib/format";
import { useLast, useRecords } from "@/lib/records";
import { cn } from "@/lib/utils";
import { Ledger, TrialBalance } from "./ledger";
import { BalanceSheet, IncomeStatement } from "./statements";
import { Pph, Ppn } from "./taxes";
import type { Report } from "./types";

const TABS = [
  { key: "laba-rugi", label: "Profit and loss" },
  { key: "neraca", label: "Balance sheet" },
  { key: "neraca-saldo", label: "Trial balance" },
  { key: "buku-besar", label: "General ledger" },
  { key: "ppn", label: "PPN summary" },
  { key: "pph", label: "PPh 23" },
];

const EVER = "2000-01-01";

export default function FinanceReportsPage() {
  const today = isoDate();
  const thisYear = today.slice(0, 4);
  const [tab, setTab] = useParam("tab", TABS.map((t) => t.key));
  const [fromParam, setFrom] = useParam("dari");
  const [toParam, setTo] = useParam("sampai");
  const [accountParam] = useParam("akun");
  const from = fromParam || `${thisYear}-01-01`;
  const to = toParam || today;
  const account = accountParam || "1200";
  const answer = useRecords<Report>(`/api/reports/finance?${new URLSearchParams({ from, to, account })}`);
  const data = useLast(answer.data);

  const years = [...new Set([thisYear, ...(data?.years ?? []).map(String)])].sort().reverse();
  const end = (year: string) => (year === thisYear ? today : `${year}-12-31`);
  const preset = from === EVER && to === today ? "semua" : years.find((y) => from === `${y}-01-01` && (to === end(y) || to === `${y}-12-31`)) ?? "";
  const choose = (value: string) => {
    if (!value) return;
    setFrom(value === "semua" ? EVER : value === thisYear ? "" : `${value}-01-01`);
    setTo(value === "semua" || value === thisYear ? "" : end(value));
  };

  return (
    <WorkPage title="Financial reports" sub="From posted journals. Invoices, receipts, vendor bills, and vendor payments enter the journals on their own.">
      <div className="filters" role="group" aria-label="Report period">
        <Select aria-label="Period" value={preset} onChange={(e) => choose(e.target.value)}>
          {years.map((y) => <option key={y} value={y}>Year {y}</option>)}
          <option value="semua">All periods</option>
          {!preset && <option value="">Custom dates</option>}
        </Select>
        <DateBox label="From" value={from} max={to} onValue={setFrom} />
        <DateBox label="To" value={to} min={from} onValue={setTo} />
      </div>
      <Tabs label="Report" tabs={TABS} value={tab} onChange={setTab}>
        <div className={cn("under-tabs", data && !answer.data && "is-stale")} aria-busy={!answer.data}>
          {!data && <section className="panel">{answer.error ? <ErrorState text={answer.error} onRetry={answer.reload} /> : <TableSkeleton rows={10} cols={4} />}</section>}
          {data && answer.error && <p className="note mb-3" data-tone="danger" role="alert"><span>The report for this period could not be loaded. {answer.error} <button type="button" className="link" onClick={answer.reload}>Reload</button></span></p>}
          {data && tab === "laba-rugi" && <IncomeStatement of={data} from={from} to={to} />}
          {data && tab === "neraca" && <BalanceSheet of={data} from={from} to={to} />}
          {data && tab === "neraca-saldo" && <TrialBalance of={data} from={from} to={to} />}
          {data && tab === "buku-besar" && <Ledger of={data} from={from} to={to} account={account} />}
          {data && tab === "ppn" && <Ppn of={data} />}
          {data && tab === "pph" && <Pph of={data} />}
        </div>
      </Tabs>
    </WorkPage>
  );
}

interface DateBoxProps {
  label: string;
  value: string;
  min?: string;
  max?: string;
  onValue: (value: string) => void;
}

/** Date field that waits for a complete year, so half-typed dates are not looked up. */
function DateBox({ label, value, min, max, onValue }: DateBoxProps) {
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setDraft(value);
  }
  return (
    <label className="filter-date">
      <span>{label}</span>
      <Input type="date" value={draft} min={min} max={max} onChange={(e) => { setDraft(e.target.value); if (/^20\d\d-/.test(e.target.value)) onValue(e.target.value); }} onBlur={() => setDraft(value)} />
    </label>
  );
}
