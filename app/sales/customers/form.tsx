"use client";

import { FileText } from "lucide-react";
import { Field, Loaded, RecordPage, Section } from "@/components/record";
import { Input, Textarea } from "@/components/ui/input";
import { useChoices, useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { nextCode } from "@/lib/next-code";
import { useRecordForm } from "@/lib/use-record-form";

interface Customer {
  id: string;
  companyId: string;
  code: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  province: string | null;
  country: string | null;
  postalCode: string | null;
  npwp: string | null;
}

export function CustomerForm({ id }: { id?: string }) {
  const record = useRecords<Customer>(id ? `/api/customers/${id}` : null);
  const others = useChoices<{ code: string }>(id ? null : "/api/customers");
  return <Loaded of={[record, others]}>{() => <Sheet record={record.data} code={nextCode(others.data, "CUST")} />}</Loaded>;
}

function Sheet({ record, code }: { record?: Customer; code: string }) {
  const form = useRecordForm({
    api: "/api/customers",
    list: "/sales/customers",
    noun: "Customer",
    record,
    make: (c) => ({
      code: c?.code ?? code,
      name: c?.name ?? "",
      email: c?.email ?? "",
      phone: c?.phone ?? "",
      address: c?.address ?? "",
      city: c?.city ?? "",
      province: c?.province ?? "",
      country: c?.country ?? "Indonesia",
      postalCode: c?.postalCode ?? "",
      npwp: c?.npwp ?? "",
    }),
    body: (d) => ({ ...d }),
  });
  const { bind, isNew } = form;

  return (
    <RecordPage
      form={form}
      title={record?.name ?? "New customer"}
      kind="Customer"
      listLabel="Customers"
      api="/api/customers"
      area={["sales"]}
      type="Customer"
      menu={record && [{ label: "Create quotation", icon: FileText, href: `/sales/quotations/new?customerId=${record.id}`, edits: true }]}
      remove={record && { rule: REMOVAL.Customer, row: record }}
    >
      <Section fields>
        <Field label="Name" required><Input {...bind("name")} autoFocus={isNew} placeholder="PT Example Logistics" /></Field>
        <Field label="Code" required hint={isNew ? "Cannot be changed after saving." : undefined}><Input {...bind("code")} readOnly={!isNew} /></Field>
        <Field label="Phone"><Input {...bind("phone")} type="tel" autoComplete="off" /></Field>
        <Field label="Email"><Input {...bind("email")} type="email" autoComplete="off" /></Field>
        <Field label="NPWP" hint="For tax invoices."><Input {...bind("npwp")} /></Field>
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
