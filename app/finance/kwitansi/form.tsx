"use client";

import { useSearchParams } from "next/navigation";
import { CustomerPicker, InvoicePicker, type InvoiceRow } from "@/components/pickers";
import { Field, Loaded, RecordPage, Section } from "@/components/record";
import { Input, Select, Textarea } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { isoDate, rupiah } from "@/lib/format";
import { METHOD } from "@/lib/labels";
import { useChoices, useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { useRecordForm } from "@/lib/use-record-form";

interface Payment {
  id: string;
  companyId: string;
  paymentNumber: string;
  customerId: string | null;
  customer: { name: string } | null;
  referenceId: string | null;
  paymentDate: string;
  amount: string;
  method: string;
  bankAccount: string | null;
  description: string | null;
  notes: string | null;
  status: string;
}

const rest = (i: InvoiceRow) => Math.max(Number(i.grandTotal) - Number(i.paidAmount), 0);
const fromInvoice = (i: InvoiceRow) => ({ referenceId: i.id, customerId: i.customerId, amount: rest(i), description: `Payment for invoice ${i.invoiceNumber}` });

export function KwitansiForm({ id }: { id?: string }) {
  const invoiceId = useSearchParams().get("invoiceId");
  const record = useRecords<Payment>(id ? `/api/payments/${id}` : null);
  const invoices = useChoices<InvoiceRow>("/api/invoices");
  return (
    <Loaded of={[record, invoices]}>
      {() => <Sheet record={record.data} invoices={invoices.data!} from={id ? undefined : invoices.data!.find((i) => i.id === invoiceId)} />}
    </Loaded>
  );
}

function Sheet({ record, invoices, from }: { record?: Payment; invoices: InvoiceRow[]; from?: InvoiceRow }) {
  const form = useRecordForm({
    api: "/api/payments",
    list: "/finance/kwitansi",
    noun: "Receipt",
    record,
    make: (p) => ({
      referenceId: p?.referenceId ?? "",
      customerId: p?.customerId ?? "",
      paymentDate: isoDate(p?.paymentDate ?? new Date()),
      amount: Number(p?.amount ?? 0),
      method: p?.method ?? "transfer",
      bankAccount: p?.bankAccount ?? "",
      description: p?.description ?? "",
      notes: p?.notes ?? "",
      ...(from && fromInvoice(from)),
    }),
    body: (d) => ({ ...d, referenceId: d.referenceId || null, referenceType: d.referenceId ? "Invoice" : null }),
    check: (d) => (!d.customerId ? "Choose the customer who paid." : d.amount <= 0 ? "Enter the amount received." : undefined),
  });
  const { draft, set, bind, pick, num } = form;
  const invoice = invoices.find((i) => i.id === draft.referenceId);
  // What this receipt already covers is part of the remaining bill while it is being edited.
  const open = invoice && rest(invoice) + (record?.referenceId === invoice.id ? Number(record.amount) : 0);

  return (
    <RecordPage
      form={form}
      title={record?.paymentNumber ?? "New receipt"}
      kind="Receipt for money received from a customer"
      listLabel="Receipts"
      api="/api/payments"
      area={["finance"]}
      type="Payment"
      files
      pdf={record && `/api/payments/${record.id}/pdf`}
      remove={record && { rule: REMOVAL.Payment, row: record }}
    >
      <Section fields>
        <Field label="For invoice" hint="Leave empty for a down payment or a payment without an invoice." wide>
          <InvoicePicker
            value={draft.referenceId}
            onChange={(referenceId, row) => set(row && !record ? fromInvoice(row) : row ? { referenceId, customerId: row.customerId } : { referenceId })}
            known={invoice?.invoiceNumber}
            only={(i) => i.id === draft.referenceId || (!["draft", "cancelled", "paid"].includes(i.status) && (!draft.customerId || i.customerId === draft.customerId))}
          />
        </Field>
        <Field label="Received from" required><CustomerPicker {...pick("customerId")} known={record?.customer?.name} disabled={!!draft.referenceId} /></Field>
        <Field label="Date received" required><Input {...bind("paymentDate")} type="date" /></Field>
        <Field
          label="Amount (Rp)"
          required
          hint={open === undefined ? undefined : draft.amount > open + 0.5 ? <span className="text-danger">This is {rupiah(draft.amount - open)} more than the balance due and will be recorded as an overpayment.</span> : `Balance due before this receipt: ${rupiah(open)}.`}
        >
          <NumberInput money {...num("amount")} />
        </Field>
        <Field label="Payment method"><Select {...bind("method")}>{Object.entries(METHOD).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
        <Field label="Payment for" required hint="Printed on the receipt." wide><Input {...bind("description")} placeholder="Down payment for quotation 0139/MDA/I-2027" /></Field>
        <Field label="Account or reference"><Input {...bind("bankAccount")} placeholder="Account number or transaction number" /></Field>
        <Field label="Internal notes"><Textarea {...bind("notes")} rows={2} /></Field>
      </Section>
    </RecordPage>
  );
}
