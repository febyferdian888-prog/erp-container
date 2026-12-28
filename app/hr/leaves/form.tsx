"use client";

import { useSearchParams } from "next/navigation";
import { Ban, RotateCcw } from "lucide-react";
import { EmployeePicker } from "@/components/pickers";
import { Field, Loaded, RecordPage, Section, Value } from "@/components/record";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { counted, daysBetween, isoDate, tanggal } from "@/lib/format";
import { LEAVE, word } from "@/lib/labels";
import { useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { useRecordForm } from "@/lib/use-record-form";

interface Leave {
  id: string;
  employeeId: string;
  employee: { name: string; employeeNumber: string };
  leaveType: string;
  startDate: string;
  endDate: string;
  reason: string | null;
  status: string;
  approvedBy: string | null;
  approvedAt: string | null;
  notes: string | null;
}

export function LeaveForm({ id }: { id?: string }) {
  const employeeId = useSearchParams().get("employeeId") ?? "";
  const record = useRecords<Leave>(id ? `/api/leaves/${id}` : null);
  return <Loaded of={[record]}>{() => <Sheet record={record.data} employeeId={employeeId} />}</Loaded>;
}

function Sheet({ record, employeeId }: { record?: Leave; employeeId: string }) {
  const form = useRecordForm({
    api: "/api/leaves",
    list: "/hr/leaves",
    noun: "Leave request",
    record,
    scoped: false,
    make: (l) => ({
      employeeId: l?.employeeId ?? employeeId,
      leaveType: l?.leaveType ?? "Annual",
      startDate: isoDate(l?.startDate ?? new Date()),
      endDate: isoDate(l?.endDate ?? new Date()),
      reason: l?.reason ?? "",
      notes: l?.notes ?? "",
    }),
    body: (d) => ({ ...d }),
    check: (d) => (!d.employeeId ? "Choose the employee first." : d.endDate < d.startDate ? "The last day cannot be before the first day." : undefined),
  });
  const { draft, bind, pick, act, busy } = form;
  const status = record?.status ?? "pending";
  const nights = daysBetween(draft.startDate, draft.endDate);

  return (
    <RecordPage
      form={form}
      title={record ? `${word(LEAVE, record.leaveType)}, ${record.employee.name}` : "New leave request"}
      kind="Leave"
      listLabel="Leave"
      api="/api/leaves"
      area={["hr"]}
      type="Leave"
      history={false}
      status={{ kind: "Leave", value: status }}
      actions={record && status === "pending" && (
        <>
          <Button type="button" disabled={!!busy} onClick={() => act({ status: "approved" }, "Leave approved")}>Approve</Button>
          <Button type="button" variant="outline" disabled={!!busy} onClick={() => act({ status: "rejected" }, "Leave rejected")}>Reject</Button>
        </>
      )}
      menu={record && [
        ...(status !== "pending" ? [{ label: "Return to pending", icon: RotateCcw, onSelect: () => act({ status: "pending" }, "The request is waiting for a decision again"), edits: true }] : []),
        ...(status === "pending" || status === "approved" ? [{ label: "Cancel leave", icon: Ban, onSelect: () => act({ status: "cancelled" }, "Leave cancelled"), edits: true }] : []),
      ]}
      remove={record && { rule: REMOVAL.Leave, row: record }}
    >
      <Section fields>
        {record
          ? <Value label="Employee">{record.employee.name}, {record.employee.employeeNumber}</Value>
          : <Field label="Employee" required><EmployeePicker {...pick("employeeId")} only={(e) => e.status === "active"} /></Field>}
        <Field label="Leave type"><Select {...bind("leaveType")}>{Object.entries(LEAVE).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
        <Field label="First day" required><Input {...bind("startDate")} type="date" /></Field>
        <Field label="Last day" required hint={nights === null ? undefined : `${counted(nights + 1, "day")}, including weekends.`}><Input {...bind("endDate")} type="date" min={draft.startDate} /></Field>
        {status === "approved" && record?.approvedAt && <Value label="Approved">{tanggal(record.approvedAt)}, {record.approvedBy}</Value>}
        <Field label="Reason" wide><Textarea {...bind("reason")} rows={2} /></Field>
        <Field label="Note" wide><Textarea {...bind("notes")} rows={2} /></Field>
      </Section>
    </RecordPage>
  );
}
