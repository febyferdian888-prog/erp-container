"use client";

import { useSearchParams } from "next/navigation";
import { Ban, RotateCcw } from "lucide-react";
import { ProjectPicker } from "@/components/pickers";
import { Field, Loaded, RecordPage, Section, Value } from "@/components/record";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { isoDate } from "@/lib/format";
import { useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { useRecordForm } from "@/lib/use-record-form";
import { NEXT_STEP } from "./next-step";

interface WorkOrder {
  id: string;
  companyId: string;
  orderNumber: string;
  title: string | null;
  description: string | null;
  status: string;
  startDate: string | null;
  targetEndDate: string | null;
  actualEndDate: string | null;
  notes: string | null;
  projectId: string;
  project: { projectName: string };
}

export function WorkOrderForm({ id }: { id?: string }) {
  const projectId = useSearchParams().get("projectId") ?? "";
  const record = useRecords<WorkOrder>(id ? `/api/work-orders/${id}` : null);
  return <Loaded of={[record]}>{() => <Sheet record={record.data} projectId={projectId} />}</Loaded>;
}

function Sheet({ record, projectId }: { record?: WorkOrder; projectId: string }) {
  const form = useRecordForm({
    api: "/api/work-orders",
    list: "/operational/work-orders",
    noun: "Work order",
    record,
    make: (w) => ({
      projectId: w?.projectId ?? projectId,
      title: w?.title ?? "",
      description: w?.description ?? "",
      startDate: w?.startDate ? isoDate(w.startDate) : "",
      targetEndDate: w?.targetEndDate ? isoDate(w.targetEndDate) : "",
      actualEndDate: w?.actualEndDate ? isoDate(w.actualEndDate) : "",
      notes: w?.notes ?? "",
    }),
    body: (d) => ({ ...d }),
    check: (d) => {
      if (!d.projectId) return "Choose the project first.";
      if (d.startDate && d.targetEndDate && d.targetEndDate < d.startDate) return "Target completion cannot be before the start date.";
    },
  });
  const { draft, bind, pick, act, busy } = form;
  const status = record?.status ?? "draft";
  const next = NEXT_STEP[status];

  const move = (to: string) => act({
    status: to,
    ...(to === "in_progress" && !draft.startDate ? { startDate: isoDate() } : {}),
    ...(to === "completed" && !draft.actualEndDate ? { actualEndDate: isoDate() } : {}),
  }, "Work order stage updated");

  return (
    <RecordPage
      form={form}
      title={record?.orderNumber ?? "New work order"}
      kind="Work order"
      listLabel="Work orders"
      api="/api/work-orders"
      area={["operational"]}
      type="WorkOrder"
      files
      status={{ kind: "WorkOrder", value: status, onMove: record && move }}
      actions={record && next && <Button type="button" disabled={!!busy} onClick={() => move(next.to)}>{next.label}</Button>}
      menu={record && [status === "cancelled"
        ? { label: "Reopen as draft", icon: RotateCcw, onSelect: () => act({ status: "draft" }, "Work order returned to draft"), edits: true }
        : { label: "Cancel work order", icon: Ban, onSelect: () => act({ status: "cancelled" }, "Work order cancelled"), edits: true }]}
      remove={record && { rule: REMOVAL.WorkOrder, row: record }}
    >
      <Section fields>
        <Field label="Work" required><Input {...bind("title")} autoFocus={form.isNew} placeholder="Cut and weld the main frame" /></Field>
        {record ? <Value label="Project">{record.project.projectName}</Value> : <Field label="Project" required><ProjectPicker {...pick("projectId")} /></Field>}
        <Field label="Start date"><Input {...bind("startDate")} type="date" /></Field>
        <Field label="Target completion"><Input {...bind("targetEndDate")} type="date" /></Field>
        {(status === "completed" || draft.actualEndDate) && <Field label="Completed"><Input {...bind("actualEndDate")} type="date" /></Field>}
      </Section>
      <Section title="Work description"><Textarea {...bind("description")} rows={5} aria-label="Work description" placeholder="What is done, dimensions, and materials used" /></Section>
      <Section title="Note"><Textarea {...bind("notes")} rows={2} aria-label="Note" /></Section>
    </RecordPage>
  );
}
