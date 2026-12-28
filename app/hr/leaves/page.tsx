"use client";

import { DataView, pick, statusOf, type Column } from "@/components/data-view";
import { LEAVE, word } from "@/lib/labels";
import { REMOVAL } from "@/lib/removal";

interface LeaveRequest {
  id: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  days: number;
  status: string;
  employee: { employeeNumber: string; name: string; department: string | null };
}

const columns: Column<LeaveRequest>[] = [
  { key: "name", label: "Employee", value: (l) => l.employee.name },
  { key: "type", label: "Leave type", value: (l) => word(LEAVE, l.leaveType), grow: true },
  { key: "department", label: "Department", value: (l) => l.employee.department, muted: true, from: "lg" },
  { key: "start", label: "From", kind: "date", value: (l) => l.startDate },
  { key: "end", label: "To", kind: "date", value: (l) => l.endDate },
  { key: "days", label: "Days", kind: "number", value: (l) => l.days, sum: true },
];

export default function LeavesPage() {
  return (
    <DataView<LeaveRequest>
      title="Leave"
      noun="leave requests"
      url="/api/leaves"
      columns={columns}
      href={(l) => `/hr/leaves/${l.id}`}
      search={(l) => [l.employee.name, l.employee.employeeNumber, l.employee.department, word(LEAVE, l.leaveType)]}
      searchHint="Search name or leave type"
      status={statusOf("Leave")}
      date={{ label: "Leave start", of: (l) => l.startDate }}
      filters={[{ label: "Leave type", options: pick(LEAVE, (l) => l.leaveType) }]}
      groups={[{ key: "karyawan", label: "Employee", of: (l) => l.employee.name }]}
      create={{ label: "New request", href: "/hr/leaves/new", area: ["hr"] }}
      remove={REMOVAL.Leave}
      empty="Employee leave requests and their decisions are recorded here."
    />
  );
}
