"use client";

import { Field, Loaded, RecordPage, Section } from "@/components/record";
import { Input, Select, Textarea } from "@/components/ui/input";
import { WAREHOUSE } from "@/lib/labels";
import { useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { useRecordForm } from "@/lib/use-record-form";

interface Warehouse {
  id: string;
  companyId: string;
  code: string;
  name: string;
  type: string;
  description: string | null;
  address: string | null;
  isActive: boolean;
  stocks: { id: string }[];
}

export function WarehouseForm({ id }: { id?: string }) {
  const record = useRecords<Warehouse>(id ? `/api/warehouses/${id}` : null);
  return <Loaded of={[record]}>{() => <Sheet record={record.data} />}</Loaded>;
}

function Sheet({ record }: { record?: Warehouse }) {
  const form = useRecordForm({
    api: "/api/warehouses",
    list: "/supply-chain/warehouses",
    noun: "Warehouse",
    record,
    make: (w) => ({ code: w?.code ?? "", name: w?.name ?? "", type: w?.type ?? "warehouse", address: w?.address ?? "", description: w?.description ?? "", isActive: w?.isActive ?? true }),
    body: (d) => ({ ...d }),
  });
  const { bind, isNew } = form;

  return (
    <RecordPage
      form={form}
      title={record?.name ?? "New warehouse"}
      kind="Storage location"
      listLabel="Warehouses"
      api="/api/warehouses"
      area={["purchasing"]}
      type="Warehouse"
      remove={record && { rule: REMOVAL.Warehouse, row: record }}
    >
      <Section fields>
        <Field label="Name" required><Input {...bind("name")} autoFocus={isNew} placeholder="Cakung Warehouse" /></Field>
        <Field label="Code" required hint={isNew ? "Cannot be changed after saving." : undefined}><Input {...bind("code")} readOnly={!isNew} placeholder="WH-02" /></Field>
        <Field label="Type"><Select {...bind("type")}>{Object.entries(WAREHOUSE).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
        <Field label="Address" wide><Textarea {...bind("address")} rows={2} /></Field>
        <Field label="Description" wide><Textarea {...bind("description")} rows={2} /></Field>
      </Section>
    </RecordPage>
  );
}
