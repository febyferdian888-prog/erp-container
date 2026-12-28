import Link from "next/link";
import { Download } from "lucide-react";
import { downloadRows } from "@/components/data-view/download";
import type { Column } from "@/components/data-view/types";
import { Button } from "@/components/ui/button";
import { nominal, tanggal } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ledgerOf, type Amount, type ReportProps } from "./types";

interface Part {
  title: string;
  rows: Amount[];
  total: string;
  sum: number;
}

type Line = { group: string; code: string; name: string; amount: number };

const SHEET: Column<Line>[] = [
  { key: "kelompok", label: "Group", value: (l) => l.group },
  { key: "kode", label: "Code", value: (l) => l.code },
  { key: "akun", label: "Account", value: (l) => l.name, grow: true },
  { key: "jumlah", label: "Amount", kind: "money", value: (l) => l.amount },
];

const flat = (parts: Part[]): Line[] => parts.flatMap((p) => [...p.rows.map((r) => ({ group: p.title, ...r })), { group: p.title, code: "", name: p.total, amount: p.sum }]);

const Amounts = ({ n }: { n: number }) => <td className={cn("num", n < 0 && "text-danger")}>{nominal(n)}</td>;

function Parts({ parts, grand, link }: { parts: Part[]; grand?: { label: string; value: number }; link: (code: string) => string }) {
  return (
    <table className="statement">
      <thead><tr><th scope="col">Account</th><th scope="col" className="num">Amount (Rp)</th></tr></thead>
      {parts.map((p) => (
        <tbody key={p.title}>
          <tr className="statement-group"><th scope="rowgroup" colSpan={2}>{p.title}</th></tr>
          {p.rows.map((r) => <tr key={r.code + r.name}><td>{r.code ? <Link className="statement-link" href={link(r.code)}><span className="code">{r.code}</span>{r.name}</Link> : r.name}</td><Amounts n={r.amount} /></tr>)}
          {!p.rows.length && <tr><td colSpan={2} className="text-ink-3">No transactions in this period</td></tr>}
          <tr className="statement-sum"><td>{p.total}</td><Amounts n={p.sum} /></tr>
        </tbody>
      ))}
      {grand && <tfoot><tr className="statement-grand"><td>{grand.label}</td><Amounts n={grand.value} /></tr></tfoot>}
    </table>
  );
}

const Save = ({ title, parts }: { title: string; parts: Part[] }) => <Button variant="outline" size="sm" onClick={() => void downloadRows(title, SHEET, flat(parts))}><Download aria-hidden="true" />Download Excel</Button>;

export function IncomeStatement({ of: { incomeStatement: s }, from, to }: ReportProps) {
  const parts: Part[] = [
    { title: "Income", rows: s.revenue, total: "Total income", sum: s.totalRevenue },
    { title: "Purchases and expenses", rows: s.expense, total: "Total purchases and expenses", sum: s.totalExpense },
  ];
  const grand = { label: s.netIncome < 0 ? "Net loss" : "Net profit", value: s.netIncome };
  return (
    <section className="panel panel-paper" aria-labelledby="income">
      <div className="panel-head">
        <div>
          <h2 id="income" className="panel-title">Profit and loss</h2>
          <p className="panel-note">{tanggal(from)} to {tanggal(to)}. Open an account to see its transactions in the ledger.</p>
        </div>
        <Save title="Profit and loss" parts={[...parts, { title: "", rows: [], total: grand.label, sum: grand.value }]} />
      </div>
      <Parts parts={parts} grand={grand} link={(code) => ledgerOf(code, from, to)} />
      <p className="panel-hint">Purchases are recorded as an expense as soon as the vendor bill is issued. Until a bill is recorded, the profit here looks higher than it really is.</p>
    </section>
  );
}

export function BalanceSheet({ of: { balanceSheet: b }, from, to }: ReportProps) {
  const owned: Part[] = [{ title: "Assets", rows: b.assets, total: "Total assets", sum: b.totalAssets }];
  const owed: Part[] = [
    { title: "Liabilities", rows: b.liabilities, total: "Total liabilities", sum: b.totalLiabilities },
    { title: "Equity", rows: [...b.equity, { code: "", name: "Current profit (loss)", amount: b.earnings }], total: "Total equity", sum: b.totalEquity },
  ];
  const right = b.totalLiabilities + b.totalEquity;
  const gap = b.totalAssets - right;
  const link = (code: string) => ledgerOf(code, from, to);
  return (
    <section className="panel" aria-labelledby="balance">
      <div className="panel-head">
        <div>
          <h2 id="balance" className="panel-title">Balance sheet</h2>
          <p className="panel-note">Position as of {tanggal(to)}, including all earlier transactions.</p>
        </div>
        <Save title="Balance sheet" parts={[...owned, ...owed]} />
      </div>
      {Math.abs(gap) >= 1 && <p className="note m-4" data-tone="danger" role="alert"><span>The balance sheet does not balance, difference Rp {nominal(gap)}. Check manual journals that use accounts outside the chart of accounts.</span></p>}
      <div className="halves">
        <Parts parts={owned} link={link} />
        <Parts parts={owed} grand={{ label: "Liabilities and equity", value: right }} link={link} />
      </div>
      {Math.abs(gap) < 1 && <p className="panel-hint">The balance sheet balances: total assets equal liabilities plus equity.</p>}
    </section>
  );
}
