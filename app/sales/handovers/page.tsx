"use client";

import { FileDown } from "lucide-react";
import { DataView, statusOf, type Column } from "@/components/data-view";
import { REMOVAL } from "@/lib/removal";

interface Handover {
  id: string;
  number: string;
  handoverDate: string;
  works: string;
  receivedByName: string | null;
  status: string;
  salesOrder: { soNumber: string; poNumber: string; customer: { name: string } };
}

const columns: Column<Handover>[] = [
  { key: "number", label: "Number", value: (h) => h.number },
  { key: "customer", label: "Customer", value: (h) => h.salesOrder.customer.name, grow: true },
  { key: "so", label: "Sales Order", value: (h) => h.salesOrder.soNumber },
  { key: "po", label: "Customer PO", value: (h) => h.salesOrder.poNumber, muted: true, from: "lg" },
  { key: "date", label: "BASTP date", kind: "date", value: (h) => h.handoverDate },
  { key: "signer", label: "Signed by", value: (h) => (h.status === "signed" ? h.receivedByName : null), muted: true, from: "xl" },
];

export default function HandoversPage() {
  return (
    <DataView<Handover>
      title="BASTP"
      noun="BASTP"
      url="/api/handovers"
      columns={columns}
      href={(h) => `/sales/handovers/${h.id}`}
      search={(h) => [h.number, h.salesOrder.customer.name, h.salesOrder.soNumber, h.salesOrder.poNumber, h.works, h.receivedByName]}
      searchHint="Search number, customer, SO, or work"
      status={statusOf("WorkHandover")}
      date={{ label: "BASTP date", of: (h) => h.handoverDate }}
      groups={[{ key: "pelanggan", label: "Customer", of: (h) => h.salesOrder.customer.name }]}
      create={{ label: "New BASTP", href: "/sales/handovers/new", area: ["sales", "operational"] }}
      actions={(h) => [{ label: "Download PDF", icon: FileDown, href: `/api/handovers/${h.id}/pdf`, external: true }]}
      remove={REMOVAL.WorkHandover}
      empty="Orders of services only are closed with a BASTP instead of a delivery order. Open the order once the work is finished, then choose Create BASTP."
    />
  );
}
