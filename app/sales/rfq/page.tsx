"use client";

import { FileText } from "lucide-react";
import { DataView, statusOf, type Column } from "@/components/data-view";
import { REMOVAL } from "@/lib/removal";

interface Rfq {
  id: string;
  number: string;
  customer: { name: string };
  title: string;
  requestDate: string;
  targetDate: string | null;
  status: string;
}

const columns: Column<Rfq>[] = [
  { key: "number", label: "Number", value: (r) => r.number },
  { key: "customer", label: "Customer", value: (r) => r.customer.name },
  { key: "title", label: "Request", value: (r) => r.title, grow: true },
  { key: "date", label: "Date", kind: "date", value: (r) => r.requestDate },
  { key: "target", label: "Needed by", kind: "date", value: (r) => r.targetDate, muted: true, from: "lg" },
];

export default function RfqPage() {
  return (
    <DataView<Rfq>
      title="Customer RFQs"
      noun="RFQs"
      url="/api/rfqs"
      columns={columns}
      href={(r) => `/sales/rfq/${r.id}`}
      search={(r) => [r.number, r.customer.name, r.title]}
      searchHint="Search number, customer, or request"
      status={statusOf("RFQ")}
      date={{ label: "RFQ date", of: (r) => r.requestDate }}
      groups={[{ key: "pelanggan", label: "Customer", of: (r) => r.customer.name }]}
      create={{ label: "New RFQ", href: "/sales/rfq/new", area: ["sales"] }}
      actions={(r) => [{ label: "Create a quotation from this RFQ", icon: FileText, href: `/sales/quotations/new?rfqId=${r.id}` }]}
      remove={REMOVAL.RFQ}
      empty="Record customer requests here, then turn them into quotations without retyping the items."
    />
  );
}
