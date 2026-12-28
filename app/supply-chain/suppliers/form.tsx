"use client";

import { ShoppingCart } from "lucide-react";
import { Field, Loaded, RecordPage, Section } from "@/components/record";
import { Input, Textarea } from "@/components/ui/input";
import { nextCode } from "@/lib/next-code";
import { useChoices, useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { useRecordForm } from "@/lib/use-record-form";

interface Supplier {
  id: string;
  companyId: string;
  code: string;
  name: string;
  email: string | null;
  phone: string | null;
  picName: string | null;
  address: string | null;
  city: string | null;
  province: string | null;
  country: string | null;
  postalCode: string | null;
  npwp: string | null;
  bankName: string | null;
  bankAccount: string | null;
}

export function SupplierForm({ id }: { id?: string }) {
  const record = useRecords<Supplier>(id ? `/api/suppliers/${id}` : null);
  const others = useChoices<{ code: string }>(id ? null : "/api/suppliers");
  return <Loaded of={[record, others]}>{() => <Sheet record={record.data} code={nextCode(others.data, "SUP")} />}</Loaded>;
}

function Sheet({ record, code }: { record?: Supplier; code: string }) {
  const form = useRecordForm({
    api: "/api/suppliers",
    list: "/supply-chain/suppliers",
    noun: "Vendor",
    record,
    make: (s) => ({
      code: s?.code ?? code,
      name: s?.name ?? "",
      email: s?.email ?? "",
      phone: s?.phone ?? "",
      picName: s?.picName ?? "",
      address: s?.address ?? "",
      city: s?.city ?? "",
      province: s?.province ?? "",
      country: s?.country ?? "Indonesia",
      postalCode: s?.postalCode ?? "",
      npwp: s?.npwp ?? "",
      bankName: s?.bankName ?? "",
      bankAccount: s?.bankAccount ?? "",
    }),
    body: (d) => ({ ...d }),
  });
  const { bind, isNew } = form;

  return (
    <RecordPage
      form={form}
      title={record?.name ?? "New vendor"}
      kind="Vendor"
      listLabel="Vendors"
      api="/api/suppliers"
      area={["purchasing"]}
      type="Supplier"
      menu={record && [{ label: "Create Purchase Order", icon: ShoppingCart, href: `/supply-chain/purchase-orders/new?supplierId=${record.id}`, edits: true }]}
      remove={record && { rule: REMOVAL.Supplier, row: record }}
    >
      <Section fields>
        <Field label="Name" required><Input {...bind("name")} autoFocus={isNew} placeholder="PT Example Spare Parts" /></Field>
        <Field label="Code" required hint={isNew ? "Cannot be changed after saving." : undefined}><Input {...bind("code")} readOnly={!isNew} /></Field>
        <Field label="Contact name"><Input {...bind("picName")} autoComplete="off" /></Field>
        <Field label="Phone"><Input {...bind("phone")} type="tel" autoComplete="off" /></Field>
        <Field label="Email"><Input {...bind("email")} type="email" autoComplete="off" /></Field>
        <Field label="NPWP"><Input {...bind("npwp")} /></Field>
      </Section>
      <Section title="Payment account" fields>
        <Field label="Bank"><Input {...bind("bankName")} placeholder="BCA" /></Field>
        <Field label="Account number"><Input {...bind("bankAccount")} inputMode="numeric" autoComplete="off" /></Field>
      </Section>
      <Section title="Address" fields>
        <Field label="Street" wide><Textarea {...bind("address")} rows={2} /></Field>
        <Field label="City"><Input {...bind("city")} /></Field>
        <Field label="Province"><Input {...bind("province")} /></Field>
        <Field label="Postal code"><Input {...bind("postalCode")} inputMode="numeric" /></Field>
        <Field label="Country"><Input {...bind("country")} /></Field>
      </Section>
    </RecordPage>
  );
}
