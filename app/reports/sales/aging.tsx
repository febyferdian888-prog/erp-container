"use client";

import Link from "next/link";
import { BarList } from "@/components/chart/bar-list";
import { downloadRows } from "@/components/data-view/download";
import type { Column } from "@/components/data-view/types";
import { ReportTable } from "@/components/report-table";
import { Stat, Stats } from "@/components/stat";
import { joined } from "@/components/work";
import { counted, percentOf, rupiah, rupiahShort, tanggal } from "@/lib/format";
import { AGING_BUCKET_LABEL, type AgingBucket } from "@/lib/invoice-money";

export interface AgingData {
  buckets: { key: AgingBucket; total: number; count: number }[];
  totalOutstanding: number;
  overdueOutstanding: number;
  byCustomer: Party[];
  invoices: Doc[];
}

interface Party {
  customer: string;
  invoiceCount: number;
  totalInvoice: number;
  balance: number;
  oldest: number;
  buckets: Record<string, number>;
}

interface Doc {
  id: string;
  invoiceNumber: string;
  customer: string;
  invoiceDate: string;
  dueDate: string | null;
  grandTotal: number;
  balance: number;
  daysOverdue: number;
  bucket: AgingBucket;
  items: { description: string }[];
}

const WORDS = {
  piutang: { title: "Receivables aging", party: "Customer", doc: "Invoice", total: "Total receivables", href: "/finance/invoices", empty: "No receivables. Every issued invoice has been paid." },
  utang: { title: "Payables aging", party: "Vendor", doc: "Bill", total: "Total payables", href: "/supply-chain/bills", empty: "No payables. Every vendor bill has been paid." },
};

export function Aging({ of, kind }: { of: AgingData; kind: keyof typeof WORDS }) {
  const word = WORDS[kind];
  const { buckets, byCustomer, invoices: docs, totalOutstanding, overdueOutstanding } = of;
  const oldest = docs[0]?.daysOverdue ? docs[0] : null;
  const party: Column<Party>[] = [
    { key: "nama", label: word.party, value: (r) => r.customer },
    { key: "jumlah", label: word.doc, kind: "number", value: (r) => r.invoiceCount, sum: true },
    { key: "sisa", label: "Unpaid", kind: "money", value: (r) => r.balance, sum: true },
    ...buckets.map((b): Column<Party> => ({ key: b.key, label: AGING_BUCKET_LABEL[b.key], kind: "money", value: (r) => r.buckets[b.key], sum: true })),
  ];
  const full: Column<Doc>[] = [
    { key: "nomor", label: word.doc, value: (r) => r.invoiceNumber },
    { key: "nama", label: word.party, value: (r) => r.customer, grow: true },
    { key: "tanggal", label: "Date", kind: "date", value: (r) => r.invoiceDate },
    { key: "tempo", label: "Due date", kind: "date", value: (r) => r.dueDate },
    { key: "lewat", label: "Days late", kind: "number", value: (r) => r.daysOverdue },
    { key: "total", label: "Total", kind: "money", value: (r) => r.grandTotal },
    { key: "sisa", label: "Unpaid", kind: "money", value: (r) => r.balance },
    { key: "umur", label: "Age", value: (r) => AGING_BUCKET_LABEL[r.bucket] },
  ];

  return (
    <>
      <Stats>
        <Stat label={word.total} value={rupiahShort(totalOutstanding)} sub={counted(docs.length, `unpaid ${word.doc.toLowerCase()}`)} />
        <Stat label="Overdue" value={rupiahShort(overdueOutstanding)} sub={totalOutstanding > 0 ? `${percentOf(overdueOutstanding, totalOutstanding)}% of the total` : undefined} tone={overdueOutstanding > 0 ? "danger" : undefined} />
        <Stat label="Longest overdue" value={oldest ? `${counted(oldest.daysOverdue, "day")}` : "None"} sub={oldest ? joined(oldest.invoiceNumber, oldest.customer) : undefined} />
      </Stats>
      {docs.length > 0 && (
        <section className="panel" aria-labelledby="ages">
          <div className="panel-head"><h2 id="ages" className="panel-title">Unpaid by age</h2></div>
          <div className="panel-body"><BarList format={rupiah} rows={buckets.map((b) => ({ key: b.key, label: AGING_BUCKET_LABEL[b.key], value: b.total, note: counted(b.count, word.doc.toLowerCase()) }))} /></div>
        </section>
      )}
      <ReportTable
        title={`${word.title} by ${word.party.toLowerCase()}`}
        note={`Age is counted from the due date to today. Open a ${word.party.toLowerCase()} to see its documents. The Excel file lists every document one by one.`}
        columns={party}
        rows={byCustomer}
        keyOf={(r) => r.customer}
        empty={word.empty}
        onDownload={() => downloadRows(word.title, full, docs)}
        open={(r) => (
          <ul className="behind">
            {docs.filter((d) => d.customer === r.customer).map((d) => (
              <li key={d.id}>
                <span><Link className="link" href={`${word.href}/${d.id}`}>{d.invoiceNumber}</Link> {goods(d.items)}</span>
                <span className={d.daysOverdue ? "text-danger" : "text-ink-2"}>{d.dueDate ? `Due ${tanggal(d.dueDate)}` : "No due date"}{d.daysOverdue > 0 && `, ${counted(d.daysOverdue, "day")} late`}</span>
                <span className="num">{rupiah(d.balance)}</span>
              </li>
            ))}
          </ul>
        )}
      />
    </>
  );
}

const goods = (items: { description: string }[]) => (items.length ? `${items[0].description}${items.length > 1 ? `, and ${items.length - 1} more items` : ""}` : "");
