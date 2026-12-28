"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { FileText, ReceiptText } from "lucide-react";
import { DataView, type Column, type Kpi, type StatusSource } from "@/components/data-view";
import { useCanEdit } from "@/components/permissions";
import { isPast } from "@/lib/due";
import { counted, rupiah, rupiahShort, tanggal } from "@/lib/format";
import { AGING_BUCKET_LABEL, type AgingBucket } from "@/lib/invoice-money";
import { useRecords } from "@/lib/records";
import { FollowUp, type Receivable } from "./follow-up";

interface Row extends Receivable {
  paymentState: "unpaid" | "partial";
  isOverdue: boolean;
  aging: AgingBucket;
  collectionsPic: string | null;
  lastFollowUpNote: string | null;
  nextFollowUpAt: string | null;
  promise: { date: string | null; amount: number | null } | null;
}

interface Answer {
  rows: Row[];
  summary: { draftPendingBilling: { count: number; value: number; invoiceNumbers: string[] } };
  filters: { pics: string[] };
}

const API = "/api/finance/collections";
const AGES: AgingBucket[] = ["90+", "61-90", "31-60", "1-30", "not_due"];
const TONES = { not_due: "neutral", "1-30": "warning", "31-60": "warning", "61-90": "danger", "90+": "danger" } as const;

const ages: StatusSource<Row> = { of: (r) => r.aging, options: AGES.map((key) => ({ key, label: AGING_BUCKET_LABEL[key], tone: TONES[key] })) };

const columns: Column<Row>[] = [
  { key: "invoice", label: "Invoice", value: (r) => r.invoiceNumber },
  { key: "customer", label: "Customer", value: (r) => r.customerName, grow: true },
  { key: "due", label: "Due date", kind: "date", value: (r) => r.dueDate },
  { key: "days", label: "Days late", kind: "number", value: (r) => r.daysOverdue || null },
  { key: "pic", label: "PIC", value: (r) => r.collectionsPic, from: "lg" },
  { key: "next", label: "Follow-up", kind: "date", value: (r) => r.nextFollowUpAt, from: "lg", show: (r) => <span className={isPast(r.nextFollowUpAt) ? "font-semibold text-danger" : undefined}>{tanggal(r.nextFollowUpAt)}</span> },
  { key: "promise", label: "Promise to pay", kind: "date", value: (r) => r.promise?.date, from: "xl" },
  { key: "note", label: "Last note", value: (r) => r.lastFollowUpNote, muted: true, from: "xl" },
  { key: "due-amount", label: "Balance due", kind: "money", value: (r) => r.balanceDue, sum: true },
];

const aging = (rows: Row[]): Kpi[] => [...AGES].reverse().map((key) => {
  const own = rows.filter((r) => r.aging === key);
  return { label: AGING_BUCKET_LABEL[key], value: rupiahShort(own.reduce((sum, r) => sum + r.balanceDue, 0)), hint: counted(own.length, "invoice"), filter: key };
});

/** Older links and other pages open the list by state, such as ?state=overdue. */
const alias = (params: URLSearchParams) => {
  const state = params.get("state");
  return state === "overdue" ? ["terlambat"] : state === "partial" ? ["sebagian"] : state === "unpaid" ? ["belum"] : [];
};

export default function CollectionsPage() {
  const mayEdit = useCanEdit(["finance"]);
  const { data } = useRecords<Answer>(API);
  const asked = useSearchParams().get("open");
  const [open, setOpen] = useState<string | null>(asked);
  const row = data?.rows.find((r) => r.id === open);
  const drafts = data?.summary.draftPendingBilling;

  return (
    <>
      <DataView<Row>
        title="Collections"
        noun="unpaid invoices"
        url={API}
        rows={(answer: Answer) => answer.rows}
        columns={columns}
        onOpen={(r) => setOpen(r.id)}
        search={(r) => [r.invoiceNumber, r.customerName, r.collectionsPic, r.lastFollowUpNote]}
        searchHint="Search invoice, customer, or PIC"
        status={ages}
        filters={[
          { label: "Payment", options: [
            { key: "terlambat", label: "Overdue", test: (r) => r.isOverdue },
            { key: "sebagian", label: "Partially paid", test: (r) => r.paymentState === "partial" },
            { key: "belum", label: "Not paid at all", test: (r) => r.paymentState === "unpaid" },
          ] },
          { label: "Follow-up", options: [
            { key: "tanpa-pic", label: "No PIC", test: (r) => !r.collectionsPic },
            { key: "follow-up", label: "Late follow-up", test: (r) => isPast(r.nextFollowUpAt) },
            { key: "ingkar", label: "Broken promise", test: (r) => isPast(r.promise?.date) },
          ] },
        ]}
        groups={[
          { key: "pelanggan", label: "Customer", of: (r) => r.customerName },
          { key: "pic", label: "PIC", of: (r) => r.collectionsPic ?? "" },
        ]}
        kpis={aging}
        notice={!!drafts?.count && (
          <p className="note" data-tone="info">{counted(drafts.count, "invoice")} worth {rupiah(drafts.value)} still in Draft, so not counted as receivables yet: {drafts.invoiceNumbers.join(", ")}.</p>
        )}
        actions={(r) => [
          ...(mayEdit ? [{ label: "Record payment", icon: ReceiptText, href: `/finance/kwitansi/new?invoiceId=${r.id}` }] : []),
          { label: "Open invoice", icon: FileText, href: `/finance/invoices/${r.id}` },
        ]}
        alias={alias}
        empty="Every invoice sent has been paid. Invoices appear here from the day they are sent until they are paid in full."
      />
      {row && <FollowUp of={row} people={data?.filters.pics ?? []} onClose={() => setOpen(null)} />}
    </>
  );
}
