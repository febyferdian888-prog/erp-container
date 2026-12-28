"use client";

import { Ban } from "lucide-react";
import { useCanEdit } from "@/components/permissions";
import { Field, Lines, Loaded, RecordPage, Section, Totals, type LineColumn } from "@/components/record";
import { LineText } from "@/components/record/goods";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Picker } from "@/components/ui/picker";
import { ask } from "@/lib/dialog";
import { isoDate } from "@/lib/format";
import { JOURNAL_SOURCE, word } from "@/lib/labels";
import { useChoices, useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { useRecordForm } from "@/lib/use-record-form";

interface Entry {
  id: string;
  companyId: string;
  entryNumber: string;
  entryDate: string;
  description: string | null;
  status: string;
  sourceType: string | null;
  lines: { accountCode: string; description: string | null; debitAmount: string; creditAmount: string }[];
}

interface Account {
  accountCode: string;
  accountName: string;
}

interface Line {
  accountCode: string;
  description: string;
  debitAmount: number;
  creditAmount: number;
}

const blank = (): Line => ({ accountCode: "", description: "", debitAmount: 0, creditAmount: 0 });
const total = (lines: Line[], side: "debitAmount" | "creditAmount") => Math.round(lines.reduce((s, l) => s + l[side], 0) * 100) / 100;

export function JournalEntryForm({ id }: { id?: string }) {
  const record = useRecords<Entry>(id ? `/api/journal-entries/${id}` : null);
  const accounts = useChoices<Account>("/api/chart-of-accounts");
  return <Loaded of={[record, accounts]}>{() => <Sheet record={record.data} accounts={accounts.data!} />}</Loaded>;
}

function Sheet({ record, accounts }: { record?: Entry; accounts: Account[] }) {
  const mayEdit = useCanEdit(["finance"]);
  const form = useRecordForm({
    api: "/api/journal-entries",
    list: "/finance/journal-entries",
    noun: "Journal",
    record,
    make: (e) => ({
      entryDate: isoDate(e?.entryDate ?? new Date()),
      description: e?.description ?? "",
      status: e?.status ?? "draft",
      lines: e ? e.lines.map((l): Line => ({ accountCode: l.accountCode, description: l.description ?? "", debitAmount: Number(l.debitAmount), creditAmount: Number(l.creditAmount) })) : [blank(), blank()],
    }),
    body: (d) => ({ ...d }),
    check: (d) => {
      const empty = d.lines.findIndex((l) => !l.accountCode);
      if (empty >= 0) return `Line ${empty + 1} has no account.`;
      const debit = total(d.lines, "debitAmount");
      if (!debit) return "Enter the debit and credit amounts.";
      if (debit !== total(d.lines, "creditAmount")) return "Total debit and credit must match before the journal can be saved.";
    },
  });
  const { draft, set, bind, act, busy } = form;
  const status = record?.status ?? "draft";
  const debit = total(draft.lines, "debitAmount");
  const credit = total(draft.lines, "creditAmount");
  const source = record?.sourceType;

  const choices = accounts.map((a) => ({ value: a.accountCode, label: `${a.accountCode} ${a.accountName}` }));
  const columns: LineColumn<Line>[] = [
    { label: "Account", width: "34%", full: true, cell: (l, put, i) => <Picker aria-label={`Account, line ${i + 1}`} value={l.accountCode} onChange={(accountCode) => put({ accountCode })} choices={choices} known={l.accountCode} placeholder="Search account code or name" /> },
    { label: "Description", full: true, cell: (l, put, i) => <LineText aria-label={`Description, line ${i + 1}`} value={l.description} placeholder="Description" onChange={(e) => put({ description: e.target.value })} /> },
    { label: "Debit (Rp)", width: "150px", num: true, cell: (l, put) => <NumberInput money value={l.debitAmount} onValue={(debitAmount) => put({ debitAmount, ...(debitAmount ? { creditAmount: 0 } : {}) })} /> },
    { label: "Credit (Rp)", width: "150px", num: true, cell: (l, put) => <NumberInput money value={l.creditAmount} onValue={(creditAmount) => put({ creditAmount, ...(creditAmount ? { debitAmount: 0 } : {}) })} /> },
  ];

  const post = async () => {
    const yes = await ask({ title: "Post this journal to the ledger?", text: "Once posted, the journal enters the financial reports and can no longer be edited. If it is wrong, reverse it and create a new one.", confirm: "Post journal" });
    if (yes) act({ status: "posted" }, "Journal posted to the ledger");
  };
  const undo = async () => {
    const yes = await ask({ title: `Reverse journal ${record?.entryNumber}?`, text: "This journal will no longer count in the ledger and financial reports. Its contents are kept with the status Reversed.", confirm: "Reverse journal", tone: "danger" });
    if (yes) act({ status: "reversed", lines: undefined }, "Journal reversed");
  };

  return (
    <RecordPage
      form={form}
      title={record?.entryNumber ?? "New journal"}
      kind={source ? `Automatic journal from ${word(JOURNAL_SOURCE, source)}` : "General journal"}
      listLabel="Journals"
      api="/api/journal-entries"
      area={["finance"]}
      type="JournalEntry"
      history={false}
      status={{ kind: "JournalEntry", value: status }}
      locked={source
        ? `This journal was created automatically from the ${word(JOURNAL_SOURCE, source).toLowerCase()}. If the figures are wrong, edit the source document and this journal follows.`
        : status === "posted" ? "This journal has been posted to the ledger, so it cannot be edited." : status === "reversed" ? "This journal has been reversed and is not counted in the reports." : undefined}
      actions={record && status === "draft" && <Button type="button" disabled={!!busy} onClick={post}>Post</Button>}
      menu={mayEdit && !source && status === "posted" ? [{ label: "Reverse journal", icon: Ban, onSelect: undo }] : []}
      remove={record && !source && status !== "posted" ? { rule: REMOVAL.JournalEntry, row: record } : undefined}
    >
      <Section fields>
        <Field label="Date" required><Input {...bind("entryDate")} type="date" /></Field>
        <Field label="Description" wide><Input {...bind("description")} placeholder="Office electricity for December" /></Field>
      </Section>
      <Section title="Journal lines">
        <Lines label="Journal lines" lines={draft.lines} onChange={(lines) => set({ lines })} columns={columns} blank={blank} addLabel="Add line" keep={2} />
        <Totals rows={[["Total debit", debit], ["Total credit", credit]]} grand={debit === credit ? ["Difference", 0] : [`Not balanced, ${debit > credit ? "credit" : "debit"} short`, Math.abs(debit - credit)]} />
      </Section>
    </RecordPage>
  );
}
