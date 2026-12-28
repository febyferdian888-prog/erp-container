"use client";

import { DataView, activeStatus, type Column } from "@/components/data-view";
import { REMOVAL } from "@/lib/removal";

interface Supplier {
  id: string;
  code: string;
  name: string;
  email: string | null;
  phone: string | null;
  city: string | null;
  bankName: string | null;
  isActive: boolean;
}

const columns: Column<Supplier>[] = [
  { key: "name", label: "Name", value: (s) => s.name },
  { key: "code", label: "Code", value: (s) => s.code, muted: true },
  { key: "city", label: "City", value: (s) => s.city, grow: true },
  { key: "phone", label: "Phone", value: (s) => s.phone },
  { key: "email", label: "Email", value: (s) => s.email, from: "lg" },
  { key: "bank", label: "Bank", value: (s) => s.bankName, muted: true, from: "xl" },
];

export default function SuppliersPage() {
  return (
    <DataView<Supplier>
      title="Vendors"
      noun="vendors"
      url="/api/suppliers"
      columns={columns}
      href={(s) => `/supply-chain/suppliers/${s.id}`}
      search={(s) => [s.name, s.code, s.city, s.phone, s.email]}
      searchHint="Search name, code, or city"
      status={activeStatus()}
      groups={[{ key: "kota", label: "City", of: (s) => s.city ?? "" }]}
      create={{ label: "New vendor", href: "/supply-chain/suppliers/new", area: ["purchasing"] }}
      remove={REMOVAL.Supplier}
      empty="Add your vendors first; Purchase Orders and bills use their details and bank accounts."
    />
  );
}
