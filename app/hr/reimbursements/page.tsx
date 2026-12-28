"use client";

import { DataView, statusOf, type Column } from "@/components/data-view";
import { EXPENSE, word } from "@/lib/labels";
import { REMOVAL } from "@/lib/removal";

interface Reimbursement {
  id: string;
  reimbursementNumber: string;
  submissionDate: string;
  category: string | null;
  amount: string;
  status: string;
  employee: { employeeNumber: string; name: string; department: string | null };
  project: { projectNumber: string } | null;
}

const columns: Column<Reimbursement>[] = [
  { key: "number", label: "Number", value: (r) => r.reimbursementNumber },
  { key: "name", label: "Employee", value: (r) => r.employee.name, grow: true },
  { key: "category", label: "For", value: (r) => word(EXPENSE, r.category) },
  { key: "project", label: "Project", value: (r) => r.project?.projectNumber, muted: true, from: "lg" },
  { key: "date", label: "Date", kind: "date", value: (r) => r.submissionDate },
  { key: "amount", label: "Amount", kind: "money", value: (r) => r.amount, sum: true },
];

export default function ReimbursementsPage() {
  return (
    <DataView<Reimbursement>
      title="Reimbursements"
      noun="reimbursements"
      url="/api/reimbursements"
      columns={columns}
      href={(r) => `/hr/reimbursements/${r.id}`}
      search={(r) => [r.reimbursementNumber, r.employee.name, word(EXPENSE, r.category), r.project?.projectNumber]}
      searchHint="Search number, employee, or purpose"
      status={statusOf("Reimbursement")}
      date={{ label: "Request date", of: (r) => r.submissionDate }}
      groups={[
        { key: "karyawan", label: "Employee", of: (r) => r.employee.name },
        { key: "keperluan", label: "Purpose", of: (r) => word(EXPENSE, r.category) },
      ]}
      create={{ label: "New request", href: "/hr/reimbursements/new", area: ["hr"] }}
      remove={REMOVAL.Reimbursement}
      empty="Costs paid first by employees are submitted here, then approved and paid back."
    />
  );
}
