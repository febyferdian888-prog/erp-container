"use client";

import { DataView, activeStatus, type Column } from "@/components/data-view";
import { REMOVAL } from "@/lib/removal";

interface Customer {
  id: string;
  code: string;
  name: string;
  email: string | null;
  phone: string | null;
  city: string | null;
  npwp: string | null;
  isActive: boolean;
}

const columns: Column<Customer>[] = [
  { key: "name", label: "Name", value: (c) => c.name },
  { key: "code", label: "Code", value: (c) => c.code, muted: true },
  { key: "city", label: "City", value: (c) => c.city, grow: true },
  { key: "phone", label: "Phone", value: (c) => c.phone },
  { key: "email", label: "Email", value: (c) => c.email, from: "lg" },
  { key: "npwp", label: "NPWP", value: (c) => c.npwp, muted: true, from: "xl" },
];

export default function CustomersPage() {
  return (
    <DataView<Customer>
      title="Customers"
      noun="customers"
      url="/api/customers"
      columns={columns}
      href={(c) => `/sales/customers/${c.id}`}
      search={(c) => [c.name, c.code, c.city, c.phone, c.email, c.npwp]}
      searchHint="Search name, code, or city"
      status={activeStatus()}
      groups={[{ key: "kota", label: "City", of: (c) => c.city ?? "" }]}
      create={{ label: "New customer", href: "/sales/customers/new", area: ["sales"] }}
      remove={REMOVAL.Customer}
      empty="Add your customers first; quotations, orders, and invoices all use this data."
    />
  );
}
