"use client";

import Link from "next/link";
import { useCanEdit } from "@/components/permissions";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs } from "@/components/ui/tabs";
import { ActButton, Fact, joined, useWorkTab, WorkList, WorkPage } from "@/components/work";
import { isPast } from "@/lib/due";
import { counted, daysPast, dueText, isoDate, rupiah, tanggal } from "@/lib/format";
import { stageProgress } from "@/lib/project-progress";
import { change, useRecords } from "@/lib/records";
import { NEXT_STEP } from "./work-orders/next-step";

interface Project {
  id: string;
  projectNumber: string;
  projectName: string;
  status: string;
  targetEndDate: string;
  customer: { name: string } | null;
  stages: { stageNumber: number; stageName: string; status: string; progressWeight: number }[];
}

interface WorkOrder {
  id: string;
  orderNumber: string;
  title: string | null;
  status: string;
  startDate: string | null;
  targetEndDate: string | null;
  project: { id: string; projectName: string };
}

interface Bom {
  id: string;
  bomNumber: string;
  version: number;
  title: string;
  status: string;
  project: { id: string; projectName: string };
  items: { quantity: string; unitPrice: string }[];
}

const TABS = ["projects", "orders", "boms"] as const;
const open = (row: { status: string }) => row.status !== "completed" && row.status !== "cancelled";
const byTarget = (a: { targetEndDate: string | null }, b: { targetEndDate: string | null }) => (a.targetEndDate ?? "9999").localeCompare(b.targetEndDate ?? "9999");
const late = (rows: { targetEndDate: string | null }[] | undefined) => rows?.filter((r) => isPast(r.targetEndDate)).length ?? 0;

const Late = ({ count }: { count: number }) => (count ? <span className="text-danger">{count} past target</span> : <>None past target</>);

function Target({ date }: { date: string | null }) {
  return <Fact value={date ? tanggal(date) : "No date"} note={date ? `Target: ${dueText(date).toLowerCase()}` : "Target completion not set"} tone={date && daysPast(date) > 0 ? "danger" : undefined} />;
}

export default function OperationalDesk() {
  const projects = useRecords<Project[]>("/api/projects");
  const orders = useRecords<WorkOrder[]>("/api/work-orders");
  const boms = useRecords<Bom[]>("/api/boms");
  const mayEdit = useCanEdit(["operational"]);

  const running = projects.data?.filter(open).sort(byTarget);
  const undone = orders.data?.filter(open).sort(byTarget);
  const drafts = boms.data?.filter((b) => b.status === "draft");
  const [tab, setTab] = useWorkTab(TABS, [running?.length, undone?.length, drafts?.length]);

  const advance = async (w: WorkOrder) => {
    const step = NEXT_STEP[w.status];
    await change(`/api/work-orders/${w.id}`, "PUT", {
      status: step.to,
      ...(step.to === "in_progress" && !w.startDate && { startDate: isoDate() }),
      ...(step.to === "completed" && { actualEndDate: isoDate() }),
    }, `${w.orderNumber}: stage updated`);
  };

  return (
    <WorkPage
      title="Operations workspace"
      tools={mayEdit && (
        <>
          <Button asChild variant="outline"><Link href="/operational/work-orders/new">New work order</Link></Button>
          <Button asChild><Link href="/operational/projects/new">New project</Link></Button>
        </>
      )}
    >
      <Tabs
        cards
        label="Operations tasks"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "projects", label: "Projects in progress", count: running?.length, sub: !!running?.length && <Late count={late(running)} /> },
          { key: "orders", label: "Unfinished work orders", count: undone?.length, sub: !!undone?.length && <Late count={late(undone)} /> },
          { key: "boms", label: "BOMs not approved", count: drafts?.length },
        ]}
      >
        {tab === "projects" && (
          <WorkList
            title="Projects in progress"
            note="Sorted by nearest target completion."
            of={{ ...projects, data: running }}
            keyOf={(p) => p.id}
            search={(p) => [p.projectName, p.projectNumber, p.customer?.name]}
            hint="Search project or customer"
            empty={{ title: "No projects in progress", text: "Open a project for each fabrication job. Its stages, work orders, and costs are collected there." }}
          >
            {(p) => {
              const done = stageProgress(p.stages);
              const now = [...p.stages].sort((a, b) => a.stageNumber - b.stageNumber).find((s) => s.status !== "completed");
              return (
                <>
                  <div className="min-w-0">
                    <p className="task-title"><Link className="link" href={`/operational/projects/${p.id}`}>{p.projectName}</Link> <StatusBadge kind="Project" status={p.status} /></p>
                    <p className="task-meta">{joined(p.projectNumber, p.customer?.name ?? "no customer")}</p>
                    <p className="task-meta">
                      {p.stages.length > 0
                        ? <><span className="bar" aria-hidden="true"><span style={{ width: `${done}%` }} /></span><span>{done}% complete{now && `, now ${now.stageName}`}</span></>
                        : "Its stages are not filled in, so progress cannot be calculated."}
                    </p>
                  </div>
                  <Target date={p.targetEndDate} />
                  {mayEdit && <div className="task-side"><Button asChild size="sm" variant="soft"><Link href={`/operational/work-orders/new?projectId=${p.id}`}>Create work order</Link></Button></div>}
                </>
              );
            }}
          </WorkList>
        )}
        {tab === "orders" && (
          <WorkList
            title="Unfinished work orders"
            note="Sorted by nearest target completion."
            of={{ ...orders, data: undone }}
            keyOf={(w) => w.id}
            search={(w) => [w.orderNumber, w.title, w.project.projectName]}
            hint="Search work order or project"
            empty={{ title: "No open work orders", text: "Work orders appear here from the day they are created until they are marked complete." }}
          >
            {(w) => (
              <>
                <div className="min-w-0">
                  <p className="task-title"><Link className="link" href={`/operational/work-orders/${w.id}`}>{w.orderNumber}</Link> {w.title} <StatusBadge kind="WorkOrder" status={w.status} /></p>
                  <p className="task-meta"><span>Project <Link className="link" href={`/operational/projects/${w.project.id}`}>{w.project.projectName}</Link></span></p>
                </div>
                <Target date={w.targetEndDate} />
                {mayEdit && NEXT_STEP[w.status] && <div className="task-side"><ActButton act={() => advance(w)}>{NEXT_STEP[w.status].label}</ActButton></div>}
              </>
            )}
          </WorkList>
        )}
        {tab === "boms" && (
          <WorkList
            title="BOMs not approved yet"
            of={{ ...boms, data: drafts }}
            keyOf={(b) => b.id}
            search={(b) => [b.bomNumber, b.title, b.project.projectName]}
            hint="Search BOM or project"
            empty={{ title: "No BOMs are waiting", text: "BOMs appear here while they are drafts, until they are approved and become the basis for purchase requests." }}
          >
            {(b) => (
              <>
                <div className="min-w-0">
                  <p className="task-title"><Link className="link" href={`/operational/boms/${b.id}`}>{b.bomNumber}</Link> {b.title}</p>
                  <p className="task-meta"><span>Project <Link className="link" href={`/operational/projects/${b.project.id}`}>{b.project.projectName}</Link>, version {b.version}</span></p>
                </div>
                <Fact value={rupiah(b.items.reduce((sum, i) => sum + Number(i.quantity) * Number(i.unitPrice), 0))} note={`${counted(b.items.length, "material")}`} />
                {mayEdit && <div className="task-side"><ActButton act={() => change(`/api/boms/${b.id}`, "PUT", { status: "active" }, `${b.bomNumber} approved and active`)}>Approve BOM</ActButton></div>}
              </>
            )}
          </WorkList>
        )}
      </Tabs>
    </WorkPage>
  );
}
