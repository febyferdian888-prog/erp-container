"use client";

import { useSearchParams } from "next/navigation";
import { CheckCheck } from "lucide-react";
import { BillPicker, SupplierPicker, type BillRow } from "@/components/pickers";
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
  supplierId: string;
  supplier: { name: string } | null;
  referenceId: string | null;
  paymentDate: string;
  amount: string;
  method: string;
  bankAccount: string | null;
  description: string | null;
  notes: string | null;
  status: string;
}

const rest = (b: BillRow) => Math.max(Number(b.grandTotal) - Number(b.paidAmount), 0);
const fromBill = (b: BillRow) => ({
  referenceId: b.id,
  supplierId: b.supplierId,
  amount: rest(b),
  description: `Payment for ${b.billNumber}${b.vendorInvoiceNumber ? `, vendor invoice ${b.vendorInvoiceNumber}` : ""}`,
});

export function VendorPaymentForm({ id }: { id?: string }) {
  const billId = useSearchParams().get("billId");
  const record = useRecords<Payment>(id ? `/api/vendor-payments/${id}` : null);
  const bills = useChoices<BillRow>("/api/bills");
  return (
    <Loaded of={[record, bills]}>
      {() => <Sheet record={record.data} bills={bills.data!} from={id ? undefined : bills.data!.find((b) => b.id === billId)} />}
    </Loaded>
  );
}

function Sheet({ record, bills, from }: { record?: Payment; bills: BillRow[]; from?: BillRow }) {
  const form = useRecordForm({
    api: "/api/vendor-payments",
    list: "/supply-chain/vendor-payments",
    noun: "Payment",
    record,
    make: (p) => ({
      referenceId: p?.referenceId ?? "",
      supplierId: p?.supplierId ?? "",
      paymentDate: isoDate(p?.paymentDate ?? new Date()),
      amount: Number(p?.amount ?? 0),
      method: p?.method ?? "transfer",
      bankAccount: p?.bankAccount ?? "",
      description: p?.description ?? "",
      notes: p?.notes ?? "",
      ...(from && fromBill(from)),
    }),
    body: (d) => ({ ...d, referenceId: d.referenceId || null }),
    check: (d) => (!d.supplierId ? "Choose the vendor to pay." : d.amount <= 0 ? "Enter the amount paid." : undefined),
  });
  const { draft, set, bind, pick, num, act } = form;
  const bill = bills.find((b) => b.id === draft.referenceId);
  const open = bill && rest(bill) + (record?.referenceId === bill.id ? Number(record.amount) : 0);

  return (
    <RecordPage
      form={form}
      title={record?.paymentNumber ?? "New vendor payment"}
      kind="Payment to vendor"
      listLabel="Vendor payments"
      api="/api/vendor-payments"
      area={["finance"]}
      type="Payment"
      relatedType="VendorPayment"
      files
      status={{ kind: "VendorPayment", value: record?.status ?? "recorded" }}
      menu={record?.status === "recorded" ? [{ label: "Mark as cleared", icon: CheckCheck, onSelect: () => act({ status: "cleared" }, "Payment marked as cleared"), edits: true }] : []}
      remove={record && { rule: REMOVAL.VendorPayment, row: record }}
    >
      <Section fields>
        <Field label="For bill" hint={record ? "To move it to another bill, delete this payment and record a new one." : "Leave empty for a payment without a bill."} wide>
          <BillPicker
            value={draft.referenceId}
            onChange={(referenceId, row) => set(row ? fromBill(row) : { referenceId })}
            known={bill?.billNumber}
            only={(b) => b.id === draft.referenceId || (!["draft", "cancelled", "paid"].includes(b.status) && (!draft.supplierId || b.supplierId === draft.supplierId))}
            disabled={!!record}
          />
        </Field>
        <Field label="Paid to" required><SupplierPicker {...pick("supplierId")} known={record?.supplier?.name} disabled={!!record || !!draft.referenceId} /></Field>
        <Field label="Payment date" required><Input {...bind("paymentDate")} type="date" /></Field>
        <Field
          label="Amount (Rp)"
          required
          hint={open === undefined ? undefined : draft.amount > open + 0.5 ? <span className="text-danger">Exceeds the balance of {rupiah(open)}, so it cannot be saved yet.</span> : `Balance due before this payment: ${rupiah(open)}.`}
        >
          <NumberInput money {...num("amount")} />
        </Field>
        <Field label="Payment method"><Select {...bind("method")}>{Object.entries(METHOD).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
        <Field label="Payment for" required wide><Input {...bind("description")} placeholder="Payment for BILL-2026-0001" /></Field>
        <Field label="Account or reference"><Input {...bind("bankAccount")} placeholder="Account number or transaction number" /></Field>
        <Field label="Internal notes"><Textarea {...bind("notes")} rows={2} /></Field>
      </Section>
    </RecordPage>
  );
}
