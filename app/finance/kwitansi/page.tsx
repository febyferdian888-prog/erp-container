"use client";

import { FileDown } from "lucide-react";
import { DataView, pick, type Column } from "@/components/data-view";
import { METHOD, word } from "@/lib/labels";
import { REMOVAL } from "@/lib/removal";

interface Payment {
  id: string;
  paymentNumber: string;
  customer: { name: string } | null;
  paymentDate: string;
  amount: number;
  method: string;
  description: string | null;
}

const columns: Column<Payment>[] = [
  { key: "number", label: "Number", value: (p) => p.paymentNumber },
  { key: "customer", label: "Customer", value: (p) => p.customer?.name },
  { key: "note", label: "Description", value: (p) => p.description, grow: true, muted: true },
  { key: "date", label: "Date", kind: "date", value: (p) => p.paymentDate },
  { key: "method", label: "Payment method", value: (p) => word(METHOD, p.method), from: "lg" },
  { key: "amount", label: "Amount", kind: "money", value: (p) => p.amount, sum: true },
];

export default function KwitansiPage() {
  return (
    <DataView<Payment>
      title="Receipts"
      noun="receipts"
      url="/api/payments"
      columns={columns}
      href={(p) => `/finance/kwitansi/${p.id}`}
      search={(p) => [p.paymentNumber, p.customer?.name, p.description]}
      searchHint="Search number, customer, or description"
      date={{ label: "Payment date", of: (p) => p.paymentDate }}
      filters={[{ label: "Payment method", options: pick(METHOD, (p) => p.method) }]}
      groups={[
        { key: "pelanggan", label: "Customer", of: (p) => p.customer?.name ?? "" },
        { key: "cara", label: "Payment method", of: (p) => word(METHOD, p.method) },
      ]}
      create={{ label: "New receipt", href: "/finance/kwitansi/new", area: ["finance"] }}
      actions={(p) => [{ label: "Download PDF", icon: FileDown, href: `/api/payments/${p.id}/pdf`, external: true }]}
      remove={REMOVAL.Payment}
      empty="Every customer payment is recorded as a receipt. Choose its invoice so the balance due goes down."
    />
  );
}
