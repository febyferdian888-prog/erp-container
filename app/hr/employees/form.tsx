"use client";

import { CalendarPlus, CirclePause, CirclePlay, LogOut, ReceiptText } from "lucide-react";
import { Field, Loaded, RecordPage, Section } from "@/components/record";
import { Input, Select, Textarea } from "@/components/ui/input";
import { ask } from "@/lib/dialog";
import { isoDate } from "@/lib/format";
import { GENDER, MARITAL } from "@/lib/labels";
import { useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { useRecordForm } from "@/lib/use-record-form";

interface Employee {
  id: string;
  companyId: string;
  employeeNumber: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  province: string | null;
  country: string | null;
  postalCode: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  maritalStatus: string | null;
  department: string | null;
  position: string | null;
  status: string;
  hireDate: string;
  resignDate: string | null;
  notes: string | null;
}

const options = (words: Record<string, string>) => [<option key="" value="">Not filled in</option>, ...Object.entries(words).map(([value, label]) => <option key={value} value={value}>{label}</option>)];

export function EmployeeForm({ id }: { id?: string }) {
  const record = useRecords<Employee>(id ? `/api/employees/${id}` : null);
  return <Loaded of={[record]}>{() => <Sheet record={record.data} />}</Loaded>;
}

function Sheet({ record }: { record?: Employee }) {
  const form = useRecordForm({
    api: "/api/employees",
    list: "/hr/employees",
    noun: "Employee",
    record,
    make: (e) => ({
      name: e?.name ?? "",
      position: e?.position ?? "",
      department: e?.department ?? "",
      hireDate: isoDate(e?.hireDate ?? new Date()),
      resignDate: e?.resignDate ? isoDate(e.resignDate) : "",
      email: e?.email ?? "",
      phone: e?.phone ?? "",
      dateOfBirth: e?.dateOfBirth ? isoDate(e.dateOfBirth) : "",
      gender: e?.gender ?? "",
      maritalStatus: e?.maritalStatus ?? "",
      address: e?.address ?? "",
      city: e?.city ?? "",
      province: e?.province ?? "",
      country: e?.country ?? "Indonesia",
      postalCode: e?.postalCode ?? "",
      notes: e?.notes ?? "",
    }),
    body: (d) => ({ ...d }),
  });
  const { draft, bind, act, isNew } = form;
  const status = record?.status ?? "active";

  const resign = async () => {
    const yes = await ask({ title: `Record that ${record?.name} has left?`, text: "Employees who have left no longer appear in the leave and reimbursement choices. Their history is kept, and the leaving date can be changed on this page.", confirm: "Record departure" });
    if (yes) act({ status: "resigned", resignDate: draft.resignDate || isoDate() }, "Employee recorded as resigned");
  };

  return (
    <RecordPage
      form={form}
      title={record?.name ?? "New employee"}
      kind={record ? record.employeeNumber : "Employee"}
      listLabel="Employees"
      api="/api/employees"
      area={["hr"]}
      type="Employee"
      status={record && { kind: "Employee", value: status }}
      menu={record && (status === "active"
        ? [
            { label: "Request leave", icon: CalendarPlus, href: `/hr/leaves/new?employeeId=${record.id}`, edits: true },
            { label: "Request reimbursement", icon: ReceiptText, href: `/hr/reimbursements/new?employeeId=${record.id}`, edits: true },
            { label: "Deactivate for now", icon: CirclePause, onSelect: () => act({ status: "inactive" }, "Employee deactivated"), edits: true },
            { label: "Record departure", icon: LogOut, onSelect: resign, edits: true },
          ]
        : [{ label: "Reactivate", icon: CirclePlay, onSelect: () => act({ status: "active", resignDate: null }, "Employee active again"), edits: true }])}
      remove={record && { rule: REMOVAL.Employee, row: record }}
    >
      <Section fields>
        <Field label="Full name" required><Input {...bind("name")} autoFocus={isNew} autoComplete="off" /></Field>
        <Field label="Position"><Input {...bind("position")} placeholder="Welder" /></Field>
        <Field label="Department"><Input {...bind("department")} placeholder="Workshop" /></Field>
        <Field label="Start date" required><Input {...bind("hireDate")} type="date" /></Field>
        <Field label="Phone"><Input {...bind("phone")} type="tel" autoComplete="off" /></Field>
        <Field label="Email"><Input {...bind("email")} type="email" autoComplete="off" /></Field>
        {status === "resigned" && <Field label="Left on"><Input {...bind("resignDate")} type="date" /></Field>}
      </Section>
      <Section title="Personal details" fields>
        <Field label="Date of birth"><Input {...bind("dateOfBirth")} type="date" /></Field>
        <Field label="Gender"><Select {...bind("gender")}>{options(GENDER)}</Select></Field>
        <Field label="Marital status"><Select {...bind("maritalStatus")}>{options(MARITAL)}</Select></Field>
      </Section>
      <Section title="Address" fields>
        <Field label="Street" wide><Textarea {...bind("address")} rows={2} autoComplete="off" /></Field>
        <Field label="City"><Input {...bind("city")} autoComplete="off" /></Field>
        <Field label="Province"><Input {...bind("province")} autoComplete="off" /></Field>
        <Field label="Postal code"><Input {...bind("postalCode")} inputMode="numeric" autoComplete="off" /></Field>
        <Field label="Country"><Input {...bind("country")} autoComplete="off" /></Field>
      </Section>
      <Section title="Note"><Textarea {...bind("notes")} rows={2} aria-label="Note" /></Section>
    </RecordPage>
  );
}
