"use client";

import { DataView, pick, statusOf, type Column } from "@/components/data-view";
import { METHOD, word } from "@/lib/labels";
import { REMOVAL } from "@/lib/removal";

interface VendorPayment {
  id: string;
  paymentNumber: string;
  paymentDate: string;
  amount: string;
  method: string;
  status: string;
  description: string | null;
  supplier: { name: string; code: string } | null;
}

const columns: Column<VendorPayment>[] = [
  { key: "number", label: "Number", value: (p) => p.paymentNumber },
  { key: "vendor", label: "Vendor", value: (p) => p.supplier?.name },
  { key: "note", label: "Description", value: (p) => p.description, grow: true, muted: true },
  { key: "date", label: "Date", kind: "date", value: (p) => p.paymentDate },
  { key: "method", label: "Payment method", value: (p) => word(METHOD, p.method), from: "lg" },
  { key: "amount", label: "Amount", kind: "money", value: (p) => p.amount, sum: true },
];

export default function VendorPaymentsPage() {
  return (
    <DataView<VendorPayment>
      title="Vendor payments"
      noun="payments"
      url="/api/vendor-payments"
      columns={columns}
      href={(p) => `/supply-chain/vendor-payments/${p.id}`}
      search={(p) => [p.paymentNumber, p.supplier?.name, p.description]}
      searchHint="Search number, vendor, or description"
      status={statusOf("VendorPayment")}
      date={{ label: "Payment date", of: (p) => p.paymentDate }}
      filters={[{ label: "Payment method", options: pick(METHOD, (p) => p.method) }]}
      groups={[{ key: "vendor", label: "Vendor", of: (p) => p.supplier?.name ?? "" }]}
      create={{ label: "New payment", href: "/supply-chain/vendor-payments/new", area: ["finance"] }}
      remove={REMOVAL.VendorPayment}
      empty="Payments are recorded from due vendor bills in the Finance workspace, or directly here."
    />
  );
}
