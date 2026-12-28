"use client";

import { DataView, pick, statusOf, type Column } from "@/components/data-view";
import { JOURNAL_SOURCE, word } from "@/lib/labels";
import { REMOVAL } from "@/lib/removal";

interface JournalEntry {
  id: string;
  entryNumber: string;
  sourceType: string | null;
  entryDate: string;
  description: string | null;
  status: string;
  lines: { debitAmount: string }[];
}

const source = (e: JournalEntry) => (e.sourceType ? word(JOURNAL_SOURCE, e.sourceType) : "Manual");

const columns: Column<JournalEntry>[] = [
  { key: "number", label: "Number", value: (e) => e.entryNumber },
  { key: "note", label: "Description", value: (e) => e.description, grow: true },
  { key: "source", label: "Source", value: source, muted: true, from: "lg" },
  { key: "date", label: "Date", kind: "date", value: (e) => e.entryDate },
  { key: "amount", label: "Total debit", kind: "money", value: (e) => e.lines.reduce((sum, l) => sum + Number(l.debitAmount), 0), sum: true },
];

export default function JournalEntriesPage() {
  return (
    <DataView<JournalEntry>
      title="Journals"
      noun="journals"
      url="/api/journal-entries"
      columns={columns}
      href={(e) => `/finance/journal-entries/${e.id}`}
      search={(e) => [e.entryNumber, e.description, source(e)]}
      searchHint="Search number or description"
      status={statusOf("JournalEntry")}
      date={{ label: "Journal date", of: (e) => e.entryDate }}
      filters={[{ label: "Source", options: [...pick(JOURNAL_SOURCE, (e: JournalEntry) => e.sourceType), { key: "manual", label: "Manual", test: (e) => !e.sourceType }] }]}
      groups={[{ key: "sumber", label: "Source", of: source }]}
      board={false}
      create={{ label: "New journal", href: "/finance/journal-entries/new", area: ["finance"] }}
      remove={REMOVAL.JournalEntry}
      empty="Journals for invoices, vendor bills, and payments are recorded automatically. Create a manual journal only for adjustments."
    />
  );
}
