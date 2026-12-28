"use client";

import { DataView, statusOf, type Column } from "@/components/data-view";
import { isPast } from "@/lib/due";
import { REMOVAL } from "@/lib/removal";

interface WorkOrder {
  id: string;
  orderNumber: string;
  title: string | null;
  status: string;
  targetEndDate: string | null;
  project: { projectNumber: string; projectName: string };
}

const late = (w: WorkOrder) => isPast(w.targetEndDate) && w.status !== "completed" && w.status !== "cancelled";

const columns: Column<WorkOrder>[] = [
  { key: "number", label: "Number", value: (w) => w.orderNumber },
  { key: "title", label: "Work", value: (w) => w.title, grow: true },
  { key: "project", label: "Project", value: (w) => w.project.projectName },
  { key: "target", label: "Target completion", kind: "date", value: (w) => w.targetEndDate },
];

export default function WorkOrdersPage() {
  return (
    <DataView<WorkOrder>
      title="Work orders"
      noun="work orders"
      url="/api/work-orders"
      columns={columns}
      href={(w) => `/operational/work-orders/${w.id}`}
      search={(w) => [w.orderNumber, w.title, w.project.projectName, w.project.projectNumber]}
      searchHint="Search number, work, or project"
      status={statusOf("WorkOrder")}
      date={{ label: "Target completion", of: (w) => w.targetEndDate }}
      filters={[{ label: "Schedule", options: [{ key: "terlambat", label: "Past target", test: late }] }]}
      groups={[{ key: "proyek", label: "Project", of: (w) => w.project.projectName }]}
      create={{ label: "New work order", href: "/operational/work-orders/new", area: ["operational"] }}
      remove={REMOVAL.WorkOrder}
      empty="Work orders tell the workshop what to do, for which project, and when it must be finished."
    />
  );
}
