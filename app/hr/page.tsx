"use client";

import Link from "next/link";
import { useCanEdit } from "@/components/permissions";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs } from "@/components/ui/tabs";
import { ActButton, Fact, joined, useWorkTab, WorkList, WorkPage } from "@/components/work";
import { ask } from "@/lib/dialog";
import { counted, daysPast, dueText, rupiah, rupiahShort, tanggal } from "@/lib/format";
import { EXPENSE, LEAVE, word } from "@/lib/labels";
import { change, useRecords } from "@/lib/records";

interface Employee {
  name: string;
  employeeNumber: string;
  department: string | null;
}

interface Leave {
  id: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string | null;
  status: string;
  employee: Employee;
}

interface Claim {
  id: string;
  reimbursementNumber: string;
  submissionDate: string;
  category: string | null;
  amount: string;
  notes: string | null;
  status: string;
  employee: Employee;
  project: { projectNumber: string; projectName: string } | null;
}

const TABS = ["leaves", "claims", "away"] as const;
const span = (l: Leave) => (l.days === 1 ? tanggal(l.startDate) : `${tanggal(l.startDate)} to ${tanggal(l.endDate)}`);
const byStart = (a: Leave, b: Leave) => a.startDate.localeCompare(b.startDate);

export default function PeopleDesk() {
  const leaves = useRecords<Leave[]>("/api/leaves");
  const claims = useRecords<Claim[]>("/api/reimbursements");
  const mayEdit = useCanEdit(["hr"]);

  const asked = leaves.data?.filter((l) => l.status === "pending").sort(byStart);
  const away = leaves.data?.filter((l) => l.status === "approved" && daysPast(l.endDate) <= 0).sort(byStart);
  const unpaid = claims.data?.filter((c) => c.status === "pending" || c.status === "approved").sort((a, b) => a.submissionDate.localeCompare(b.submissionDate));
  const today = away?.filter((l) => daysPast(l.startDate) >= 0).length ?? 0;
  const [tab, setTab] = useWorkTab(TABS, [asked?.length, unpaid?.length, away?.length]);

  const decide = (l: Leave, status: string, done: string) => change(`/api/leaves/${l.id}`, "PUT", { status }, `Leave for ${l.employee.name} ${done}`);
  const settle = (c: Claim, status: string, done: string) => change(`/api/reimbursements/${c.id}`, "PUT", { status }, `${c.reimbursementNumber} ${done}`);
  const pay = async (c: Claim) => {
    const yes = await ask({ title: `Has ${c.reimbursementNumber} been paid?`, text: `Confirm after ${c.employee.name} has actually received ${rupiah(c.amount)}.`, confirm: "Mark as paid" });
    if (yes) await settle(c, "paid", "marked as paid");
  };

  return (
    <WorkPage
      title="HR workspace"
      tools={mayEdit && (
        <>
          <Button asChild variant="outline"><Link href="/hr/reimbursements/new">New reimbursement</Link></Button>
          <Button asChild><Link href="/hr/leaves/new">New leave request</Link></Button>
        </>
      )}
    >
      <Tabs
        cards
        label="HR tasks"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "leaves", label: "Leave awaiting a decision", count: asked?.length },
          { key: "claims", label: "Unpaid reimbursements", count: unpaid?.length, sub: !!unpaid?.length && rupiahShort(unpaid.reduce((sum, c) => sum + Number(c.amount), 0)) },
          { key: "away", label: "Current and upcoming leave", count: away?.length, sub: !!away?.length && (today ? `${today} on leave today` : "Everyone is in today") },
        ]}
      >
        {tab === "leaves" && (
          <WorkList
            title="Leave requests awaiting a decision"
            of={{ ...leaves, data: asked }}
            keyOf={(l) => l.id}
            search={(l) => [l.employee.name, l.employee.department, word(LEAVE, l.leaveType)]}
            hint="Search name or leave type"
            empty={{ title: "No leave requests", text: "Requests appear here until they are approved or rejected." }}
          >
            {(l) => (
              <>
                <div className="min-w-0">
                  <p className="task-title"><Link className="link" href={`/hr/leaves/${l.id}`}>{l.employee.name}</Link> {word(LEAVE, l.leaveType)}</p>
                  <p className="task-meta">{joined(l.employee.employeeNumber, l.employee.department, l.reason)}</p>
                </div>
                <Fact value={`${counted(l.days, "day")}`} note={span(l)} />
                {mayEdit && (
                  <div className="task-side">
                    <ActButton variant="outline" act={() => decide(l, "rejected", "rejected")}>Reject</ActButton>
                    <ActButton act={() => decide(l, "approved", "approved")}>Approve</ActButton>
                  </div>
                )}
              </>
            )}
          </WorkList>
        )}
        {tab === "claims" && (
          <WorkList
            title="Unpaid reimbursements"
            note="Sorted by oldest request."
            of={{ ...claims, data: unpaid }}
            keyOf={(c) => c.id}
            search={(c) => [c.reimbursementNumber, c.employee.name, word(EXPENSE, c.category), c.notes, c.project?.projectName]}
            hint="Search number, name, or purpose"
            empty={{ title: "All reimbursements have been paid", text: "Requests appear here from the day they are created until the money is paid back." }}
          >
            {(c) => (
              <>
                <div className="min-w-0">
                  <p className="task-title"><Link className="link" href={`/hr/reimbursements/${c.id}`}>{c.reimbursementNumber}</Link> {c.employee.name} <StatusBadge kind="Reimbursement" status={c.status} /></p>
                  <p className="task-meta">{joined(word(EXPENSE, c.category), c.project && `project ${c.project.projectName}`, c.notes)}</p>
                </div>
                <Fact value={rupiah(c.amount)} note={`Requested ${tanggal(c.submissionDate)}`} />
                {mayEdit && (
                  <div className="task-side">
                    {c.status === "pending" && <ActButton variant="outline" act={() => settle(c, "rejected", "rejected")}>Reject</ActButton>}
                    {c.status === "pending"
                      ? <ActButton act={() => settle(c, "approved", "approved")}>Approve</ActButton>
                      : <ActButton act={() => pay(c)}>Mark as paid</ActButton>}
                  </div>
                )}
              </>
            )}
          </WorkList>
        )}
        {tab === "away" && (
          <WorkList
            title="Employees on leave now or soon"
            of={{ ...leaves, data: away }}
            keyOf={(l) => l.id}
            search={(l) => [l.employee.name, l.employee.department, word(LEAVE, l.leaveType)]}
            hint="Search name or leave type"
            empty={{ title: "Nobody is on leave", text: "Approved leave appears here until its last day has passed." }}
          >
            {(l) => (
              <>
                <div className="min-w-0">
                  <p className="task-title"><Link className="link" href={`/hr/leaves/${l.id}`}>{l.employee.name}</Link> {word(LEAVE, l.leaveType)}</p>
                  <p className="task-meta">{joined(l.employee.employeeNumber, l.employee.department)}</p>
                </div>
                <Fact value={span(l)} note={daysPast(l.startDate) >= 0 ? "On leave" : `Starts ${dueText(l.startDate).toLowerCase()}`} />
              </>
            )}
          </WorkList>
        )}
      </Tabs>
    </WorkPage>
  );
}
