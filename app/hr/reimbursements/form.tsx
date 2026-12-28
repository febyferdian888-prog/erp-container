"use client";

import { useSearchParams } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { useCanView } from "@/components/permissions";
import { EmployeePicker, ProjectPicker } from "@/components/pickers";
import { Field, Loaded, RecordPage, Section, Value } from "@/components/record";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { isoDate, tanggal } from "@/lib/format";
import { EXPENSE } from "@/lib/labels";
import { useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { useRecordForm } from "@/lib/use-record-form";

interface Reimbursement {
  id: string;
  reimbursementNumber: string;
  employeeId: string;
  employee: { name: string; employeeNumber: string };
  projectId: string | null;
  project: { projectName: string } | null;
  submissionDate: string;
  category: string | null;
  amount: string;
  status: string;
  approvedBy: string | null;
  approvedAt: string | null;
  notes: string | null;
}

export function ReimbursementForm({ id }: { id?: string }) {
  const employeeId = useSearchParams().get("employeeId") ?? "";
  const record = useRecords<Reimbursement>(id ? `/api/reimbursements/${id}` : null);
  return <Loaded of={[record]}>{() => <Sheet record={record.data} employeeId={employeeId} />}</Loaded>;
}

function Sheet({ record, employeeId }: { record?: Reimbursement; employeeId: string }) {
  const seesProjects = useCanView(["operational"]);
  const form = useRecordForm({
    api: "/api/reimbursements",
    list: "/hr/reimbursements",
    noun: "Reimbursement",
    record,
    make: (r) => ({
      employeeId: r?.employeeId ?? employeeId,
      projectId: r?.projectId ?? "",
      submissionDate: isoDate(r?.submissionDate ?? new Date()),
      category: r?.category ?? "Transport",
      amount: Number(r?.amount ?? 0),
      notes: r?.notes ?? "",
    }),
    body: (d) => ({ ...d, projectId: d.projectId || null }),
    check: (d) => (!d.employeeId ? "Choose the employee first." : d.amount <= 0 ? "Enter the amount to reimburse." : undefined),
  });
  const { bind, pick, num, act, busy } = form;
  const status = record?.status ?? "pending";

  return (
    <RecordPage
      form={form}
      title={record?.reimbursementNumber ?? "New reimbursement"}
      kind="Reimbursement"
      listLabel="Reimbursements"
      api="/api/reimbursements"
      area={["hr"]}
      type="Reimbursement"
      history={false}
      status={{ kind: "Reimbursement", value: status }}
      actions={record && (
        <>
          {status === "pending" && <Button type="button" disabled={!!busy} onClick={() => act({ status: "approved" }, "Reimbursement approved")}>Approve</Button>}
          {status === "pending" && <Button type="button" variant="outline" disabled={!!busy} onClick={() => act({ status: "rejected" }, "Reimbursement rejected")}>Reject</Button>}
          {status === "approved" && <Button type="button" disabled={!!busy} onClick={() => act({ status: "paid" }, "Reimbursement marked as paid")}>Mark as paid</Button>}
        </>
      )}
      menu={record && status !== "pending" ? [{ label: status === "paid" ? "Mark as unpaid" : "Return to pending", icon: RotateCcw, onSelect: () => act({ status: status === "paid" ? "approved" : "pending" }, "Reimbursement status updated"), edits: true }] : []}
      remove={record && { rule: REMOVAL.Reimbursement, row: record }}
    >
      <Section fields>
        {record
          ? <Value label="Employee">{record.employee.name}, {record.employee.employeeNumber}</Value>
          : <Field label="Employee" required><EmployeePicker {...pick("employeeId")} only={(e) => e.status === "active"} /></Field>}
        <Field label="Request date" required><Input {...bind("submissionDate")} type="date" /></Field>
        <Field label="For"><Select {...bind("category")}>{Object.entries(EXPENSE).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
        <Field label="Amount (Rp)" required><NumberInput money {...num("amount")} /></Field>
        {seesProjects
          ? <Field label="Project" hint="Once approved, the amount counts as a project cost."><ProjectPicker {...pick("projectId")} known={record?.project?.projectName} placeholder="Not tied to a project" /></Field>
          : record?.project && <Value label="Project">{record.project.projectName}</Value>}
        {(status === "approved" || status === "paid") && record?.approvedAt && <Value label="Approved">{tanggal(record.approvedAt)}, {record.approvedBy}</Value>}
        <Field label="Description" wide><Textarea {...bind("notes")} rows={2} placeholder="Toll and fuel for unit delivery to Cikarang" /></Field>
      </Section>
    </RecordPage>
  );
}
