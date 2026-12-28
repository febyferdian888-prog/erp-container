"use client";

import { Field, Loaded, RecordPage, Section } from "@/components/record";
import { Input, Select } from "@/components/ui/input";
import { ACCOUNT } from "@/lib/labels";
import { useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { useRecordForm } from "@/lib/use-record-form";

interface Account {
  id: string;
  companyId: string;
  accountCode: string;
  accountName: string;
  accountType: string;
  isActive: boolean;
}

export function AccountForm({ id }: { id?: string }) {
  const record = useRecords<Account>(id ? `/api/chart-of-accounts/${id}` : null);
  return <Loaded of={[record]}>{() => <Sheet record={record.data} />}</Loaded>;
}

function Sheet({ record }: { record?: Account }) {
  const form = useRecordForm({
    api: "/api/chart-of-accounts",
    list: "/finance/chart-of-accounts",
    noun: "Account",
    record,
    make: (a) => ({ accountCode: a?.accountCode ?? "", accountName: a?.accountName ?? "", accountType: a?.accountType ?? "Asset", isActive: a?.isActive ?? true }),
    body: (d) => ({ ...d }),
  });
  const { bind, isNew } = form;

  return (
    <RecordPage
      form={form}
      title={record ? `${record.accountCode} ${record.accountName}` : "New account"}
      kind="Ledger account"
      listLabel="Chart of accounts"
      api="/api/chart-of-accounts"
      area={["finance"]}
      remove={record && { rule: REMOVAL.Account, row: record }}
    >
      <Section fields>
        <Field label="Account code" required hint={isNew ? "Cannot be changed after saving." : undefined}><Input {...bind("accountCode")} readOnly={!isNew} inputMode="numeric" placeholder="6300" autoFocus={isNew} /></Field>
        <Field label="Type" required><Select {...bind("accountType")}>{Object.entries(ACCOUNT).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
        <Field label="Account name" required wide><Input {...bind("accountName")} placeholder="Electricity and water expense" /></Field>
      </Section>
    </RecordPage>
  );
}
