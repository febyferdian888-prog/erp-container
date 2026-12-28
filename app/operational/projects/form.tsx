"use client";

import { Ban, Boxes, CirclePause, CirclePlay, ClipboardList } from "lucide-react";
import { CustomerPicker, OrderPicker } from "@/components/pickers";
import { Field, Lines, Loaded, RecordPage, Section, type LineColumn } from "@/components/record";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { ask } from "@/lib/dialog";
import { isoDate } from "@/lib/format";
import { EXECUTION } from "@/lib/labels";
import { stageProgress } from "@/lib/project-progress";
import { useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { STATUS } from "@/lib/status";
import { useRecordForm } from "@/lib/use-record-form";
import { ProjectBook } from "./book";

interface Project {
  id: string;
  companyId: string;
  projectNumber: string;
  projectName: string;
  customerId: string | null;
  customer: { name: string } | null;
  salesOrder: { id: string; soNumber: string } | null;
  executionMethod: string;
  responsible: string | null;
  startDate: string;
  targetEndDate: string;
  actualEndDate: string | null;
  budget: string;
  status: string;
  description: string | null;
  notes: string | null;
  stages: { id: string; stageName: string; description: string | null; progressWeight: number; status: string }[];
}

interface Stage {
  /** Inspections point at this id, so it travels with the line. */
  id?: string;
  stageName: string;
  description: string;
  progressWeight: number;
  status: string;
}

const STANDARD = ["Preparation", "Structure", "Interior", "Installation", "Painting", "QC"];
const stage = (stageName = ""): Stage => ({ stageName, description: "", progressWeight: 100, status: "pending" });

const COLUMNS: LineColumn<Stage>[] = [
  { label: "Stage", width: "30%", full: true, cell: (s, put) => <Input value={s.stageName} placeholder="Stage name" onChange={(e) => put({ stageName: e.target.value })} /> },
  { label: "Description", cell: (s, put) => <Input value={s.description} onChange={(e) => put({ description: e.target.value })} /> },
  { label: "Weight", width: "92px", num: true, cell: (s, put) => <NumberInput value={s.progressWeight} onValue={(progressWeight) => put({ progressWeight })} /> },
  { label: "Status", width: "150px", cell: (s, put) => <Select value={s.status} onChange={(e) => put({ status: e.target.value })}>{Object.entries(STATUS.ProjectStage).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}</Select> },
];

export function ProjectForm({ id }: { id?: string }) {
  const record = useRecords<Project>(id ? `/api/projects/${id}` : null);
  return <Loaded of={[record]}>{() => <Sheet record={record.data} />}</Loaded>;
}

function Sheet({ record }: { record?: Project }) {
  const form = useRecordForm({
    api: "/api/projects",
    list: "/operational/projects",
    noun: "Project",
    record,
    make: (p) => ({
      projectName: p?.projectName ?? "",
      customerId: p?.customerId ?? "",
      soId: p?.salesOrder?.id ?? "",
      executionMethod: p?.executionMethod ?? "supplier",
      responsible: p?.responsible ?? "",
      startDate: isoDate(p?.startDate ?? new Date()),
      targetEndDate: p ? isoDate(p.targetEndDate) : "",
      actualEndDate: p?.actualEndDate ? isoDate(p.actualEndDate) : "",
      budget: Number(p?.budget ?? 0),
      description: p?.description ?? "",
      notes: p?.notes ?? "",
      stages: (p?.stages ?? []).map((s): Stage => ({ id: s.id, stageName: s.stageName, description: s.description ?? "", progressWeight: s.progressWeight, status: s.status })),
    }),
    body: (d) => ({ ...d, customerId: d.customerId || null, soId: d.soId || null, actualEndDate: d.actualEndDate || null }),
    check: (d) => {
      if (d.targetEndDate < d.startDate) return "Target completion cannot be before the start date.";
      const nameless = d.stages.findIndex((s) => !s.stageName.trim());
      if (nameless >= 0) return `Stage ${nameless + 1} has no name.`;
    },
  });
  const { draft, set, bind, pick, num, act, busy } = form;
  const status = record?.status ?? "planned";

  const move = (to: string) => act({ status: to, ...(to === "completed" && !draft.actualEndDate ? { actualEndDate: isoDate() } : {}) }, "Project stage updated");
  const cancel = async () => {
    if (await ask({ title: `Cancel project ${record?.projectName}?`, text: "Work orders, BOMs, and costs already recorded are kept.", confirm: "Cancel project", tone: "danger" })) act({ status: "cancelled" }, "Project cancelled");
  };

  return (
    <RecordPage
      form={form}
      title={record?.projectName ?? "New project"}
      kind={record ? record.projectNumber : "Project"}
      listLabel="Projects"
      api="/api/projects"
      area={["operational"]}
      type="Project"
      files
      status={{ kind: "Project", value: status, onMove: record && move }}
      actions={record && (
        <>
          {status === "planned" && <Button type="button" disabled={!!busy} onClick={() => move("in_progress")}>Start project</Button>}
          {status === "in_progress" && <Button type="button" disabled={!!busy} onClick={() => move("completed")}>Mark as complete</Button>}
        </>
      )}
      menu={record && [
        ...(status !== "cancelled" && status !== "completed" ? [
          { label: "Create work order", icon: ClipboardList, href: `/operational/work-orders/new?projectId=${record.id}`, edits: true },
          { label: "Create BOM", icon: Boxes, href: `/operational/boms/new?projectId=${record.id}`, edits: true },
        ] : []),
        ...(status === "planned" || status === "in_progress" ? [{ label: "Put project on hold", icon: CirclePause, onSelect: () => act({ status: "on_hold" }, "Project on hold"), edits: true }] : []),
        ...(status === "on_hold" || status === "cancelled" ? [{ label: "Resume project", icon: CirclePlay, onSelect: () => act({ status: "in_progress" }, "Project in progress again"), edits: true }] : []),
        ...(status !== "cancelled" ? [{ label: "Cancel project", icon: Ban, onSelect: cancel, edits: true }] : []),
      ]}
      remove={record && { rule: REMOVAL.Project, row: record }}
      after={record && <ProjectBook projectId={record.id} />}
    >
      <Section fields>
        <Field label="Project name" required><Input {...bind("projectName")} autoFocus={form.isNew} placeholder="Fabrication of 10 reefer containers 20 ft" /></Field>
        <Field label="Customer"><CustomerPicker {...pick("customerId")} known={record?.customer?.name} placeholder="Internal, no customer" /></Field>
        <Field label="Sales Order" hint="Its contract value is used to calculate the project margin.">
          <OrderPicker
            value={draft.soId}
            known={record?.salesOrder?.soNumber}
            only={(o) => o.status !== "cancelled" && (!o.projectId || o.projectId === record?.id)}
            placeholder="None yet"
            onChange={(soId, row) => set((d) => ({ soId, customerId: d.customerId || row?.customerId || "" }))}
          />
        </Field>
        <Field label="Budget (Rp)"><NumberInput money {...num("budget")} /></Field>
        <Field label="Start date" required><Input {...bind("startDate")} type="date" /></Field>
        <Field label="Target completion" required><Input {...bind("targetEndDate")} type="date" /></Field>
        <Field label="Carried out by"><Select {...bind("executionMethod")}>{Object.entries(EXECUTION).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
        <Field label="Person in charge"><Input {...bind("responsible")} autoComplete="off" /></Field>
        {(status === "completed" || draft.actualEndDate) && <Field label="Completed"><Input {...bind("actualEndDate")} type="date" /></Field>}
        <Field label="Description" wide><Textarea {...bind("description")} rows={2} /></Field>
        <Field label="Note" wide><Textarea {...bind("notes")} rows={2} /></Field>
      </Section>
      <Section
        title="Work stages"
        note={draft.stages.length ? `${stageProgress(draft.stages)}% complete. Stages with a higher weight add more progress.` : undefined}
        tools={!draft.stages.length && <Button type="button" variant="soft" size="sm" onClick={() => set({ stages: STANDARD.map(stage) })}>Use the 6 standard stages</Button>}
      >
        <Lines label="Work stages" lines={draft.stages} onChange={(stages) => set({ stages })} columns={COLUMNS} blank={stage} keep={0} addLabel="Add stage" empty="No stages yet. Divide the work so the project's progress shows in the list." />
      </Section>
    </RecordPage>
  );
}
