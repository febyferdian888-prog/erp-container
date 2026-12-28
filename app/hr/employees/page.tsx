"use client";

import { DataView, statusOf, type Column } from "@/components/data-view";
import { REMOVAL } from "@/lib/removal";

interface Employee {
  id: string;
  employeeNumber: string;
  name: string;
  department: string | null;
  position: string | null;
  status: string;
  email: string | null;
  phone: string | null;
}

const columns: Column<Employee>[] = [
  { key: "name", label: "Name", value: (e) => e.name },
  { key: "number", label: "Number", value: (e) => e.employeeNumber, muted: true },
  { key: "position", label: "Position", value: (e) => e.position, grow: true },
  { key: "department", label: "Department", value: (e) => e.department },
  { key: "phone", label: "Phone", value: (e) => e.phone, from: "lg" },
  { key: "email", label: "Email", value: (e) => e.email, muted: true, from: "xl" },
];

export default function EmployeesPage() {
  return (
    <DataView<Employee>
      title="Employees"
      noun="employees"
      url="/api/employees"
      columns={columns}
      href={(e) => `/hr/employees/${e.id}`}
      search={(e) => [e.name, e.employeeNumber, e.position, e.department]}
      searchHint="Search name, number, or position"
      status={statusOf("Employee")}
      groups={[{ key: "departemen", label: "Department", of: (e) => e.department ?? "" }]}
      create={{ label: "New employee", href: "/hr/employees/new", area: ["hr"] }}
      remove={REMOVAL.Employee}
      empty="Add employees so leave and reimbursements can be requested in their name."
    />
  );
}
