"use client";

import { DataView, statusOf, type Column } from "@/components/data-view";
import { stageProgress } from "@/lib/project-progress";
import { REMOVAL } from "@/lib/removal";

interface Project {
  id: string;
  projectNumber: string;
  projectName: string;
  status: string;
  budget: string;
  targetEndDate: string | null;
  customer: { name: string } | null;
  stages: { status: string; progressWeight: number }[];
  workOrders: { id: string }[];
  boms: { id: string }[];
}

const done = (p: Project) => stageProgress(p.stages);

const columns: Column<Project>[] = [
  { key: "name", label: "Project", value: (p) => p.projectName },
  { key: "number", label: "Number", value: (p) => p.projectNumber, muted: true },
  { key: "customer", label: "Customer", value: (p) => p.customer?.name, grow: true },
  { key: "target", label: "Target completion", kind: "date", value: (p) => p.targetEndDate },
  {
    key: "progress", label: "Progress", kind: "number", value: done,
    show: (p) => <span className="inline-flex items-center gap-2"><span className="bar" aria-hidden="true"><span style={{ width: `${done(p)}%` }} /></span>{done(p)}%</span>,
  },
  { key: "budget", label: "Budget", kind: "money", value: (p) => p.budget, sum: true },
];

export default function ProjectsPage() {
  return (
    <DataView<Project>
      title="Projects"
      noun="projects"
      url="/api/projects"
      columns={columns}
      href={(p) => `/operational/projects/${p.id}`}
      search={(p) => [p.projectName, p.projectNumber, p.customer?.name]}
      searchHint="Search name, number, or customer"
      status={statusOf("Project")}
      date={{ label: "Target completion", of: (p) => p.targetEndDate }}
      groups={[{ key: "pelanggan", label: "Customer", of: (p) => p.customer?.name ?? "" }]}
      create={{ label: "New project", href: "/operational/projects/new", area: ["operational"] }}
      remove={REMOVAL.Project}
      empty="Open a project for each fabrication job, then record its stages, work orders, and costs in one place."
    />
  );
}
