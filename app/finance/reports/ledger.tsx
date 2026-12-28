"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Column } from "@/components/data-view/types";
import { ReportTable } from "@/components/report-table";
import { Select } from "@/components/ui/input";
import { counted, tanggal } from "@/lib/format";
import { ACCOUNT, word } from "@/lib/labels";
import { ledgerOf, type Report, type ReportProps } from "./types";

type Balance = Report["trialBalance"][number];

export function TrialBalance({ of, from, to }: ReportProps) {
  const columns: Column<Balance>[] = [
    { key: "kode", label: "Code", value: (r) => r.code },
    { key: "akun", label: "Account", value: (r) => r.name, show: (r) => <Link className="link" href={ledgerOf(r.code, from, to)}>{r.name}</Link> },
    { key: "jenis", label: "Type", value: (r) => word(ACCOUNT, r.type), muted: true },
    { key: "debit", label: "Debit", kind: "money", value: (r) => r.debit, sum: true },
    { key: "kredit", label: "Credit", kind: "money", value: (r) => r.credit, sum: true },
  ];
  return <ReportTable title="Trial balance" note={`Total debit and credit of each account up to ${tanggal(to)}.`} columns={columns} rows={of.trialBalance} keyOf={(r) => r.code} empty="No journals were posted up to this date." />;
}

interface Entry {
  id: string;
  entryId?: string;
  date: string | null;
  number: string;
  text: string;
  href?: string;
  debit: number | null;
  credit: number | null;
  balance: number;
}

const SOURCE: Record<string, string> = { Invoice: "/finance/invoices", Payment: "/finance/kwitansi", Bill: "/supply-chain/bills", PphRemit: "/supply-chain/bills", VendorPayment: "/supply-chain/vendor-payments", Reimbursement: "/hr/reimbursements" };

const ENTRIES: Column<Entry>[] = [
  { key: "tanggal", label: "Date", kind: "date", value: (r) => r.date },
  { key: "jurnal", label: "Journal", value: (r) => r.number, show: (r) => r.entryId && <Link className="link" href={`/finance/journal-entries/${r.entryId}`}>{r.number}</Link> },
  { key: "ket", label: "Description", value: (r) => r.text, grow: true, show: (r) => (r.href ? <Link className="link-quiet" href={r.href}>{r.text}</Link> : r.text) },
  { key: "debit", label: "Debit", kind: "money", value: (r) => r.debit, sum: true },
  { key: "kredit", label: "Credit", kind: "money", value: (r) => r.credit, sum: true },
  { key: "saldo", label: "Balance", kind: "money", value: (r) => r.balance },
];

export function Ledger({ of: { ledger, accounts }, from, to, account }: ReportProps & { account: string }) {
  const router = useRouter();
  const known = accounts.some((a) => a.code === account);
  const rows: Entry[] = !ledger ? [] : [
    { id: "awal", date: from, number: "", text: "Opening balance", debit: null, credit: null, balance: ledger.opening },
    ...ledger.rows.map((r, i) => ({ id: `${r.entryId}-${i}`, entryId: r.entryId, date: r.date, number: r.number, text: r.description ?? "", href: r.sourceType && r.sourceId && SOURCE[r.sourceType] ? `${SOURCE[r.sourceType]}/${r.sourceId}` : undefined, debit: r.debit, credit: r.credit, balance: r.balance })),
  ];
  return (
    <ReportTable
      key={ledger?.code}
      title={ledger ? `Ledger ${ledger.code} ${ledger.name}` : "General ledger"}
      note={ledger?.rows.length ? `${counted(ledger.rows.length, "transaction")} from ${tanggal(from)} to ${tanggal(to)}.` : `No transactions from ${tanggal(from)} to ${tanggal(to)}.`}
      ordered
      tools={(
        <Select className="ledger-pick" aria-label="Account" value={account} onChange={(e) => router.replace(ledgerOf(e.target.value, from, to), { scroll: false })}>
          {!known && <option value={account}>{account}</option>}
          {accounts.map((a) => <option key={a.code} value={a.code}>{a.code} {a.name}</option>)}
        </Select>
      )}
      columns={ENTRIES}
      rows={rows}
      keyOf={(r) => r.id}
      empty="Choose an account to see its transactions."
    />
  );
}
