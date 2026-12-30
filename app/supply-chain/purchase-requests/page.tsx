"use client";

import { DataView, statusOf, type Column } from "@/components/data-view";
import { REMOVAL } from "@/lib/removal";

interface PurchaseRequest {
  id: string;
  requestNumber: string;
  requestDate: string;
  department: string | null;
  requestedBy: string | null;
  status: string;
  project: { projectName: string } | null;
  salesOrder: { soNumber: string } | null;
  items: { description?: string; quantity: string; estimatedPrice: string }[];
  purchaseOrders: { id: string; poNumber: string }[];
}

const columns: Column<PurchaseRequest>[] = [
  { key: "number", label: "Number", value: (r) => r.requestNumber },
  { key: "so", label: "Sales Order", value: (r) => r.salesOrder?.soNumber },
  { key: "by", label: "Requested by", value: (r) => r.requestedBy, grow: true },
  { key: "department", label: "Department", value: (r) => r.department, from: "lg" },
  { key: "project", label: "Project", value: (r) => r.project?.projectName, muted: true, from: "xl" },
  { key: "date", label: "Date", kind: "date", value: (r) => r.requestDate },
  { key: "po", label: "PO", value: (r) => r.purchaseOrders.map((p) => p.poNumber).join(", "), muted: true, from: "lg" },
  { key: "items", label: "Items", kind: "number", value: (r) => r.items.length },
];

export default function PurchaseRequestsPage() {
  return (
    <DataView<PurchaseRequest>
      title="Purchase Requests"
      noun="purchase requests"
      url="/api/purchase-requests"
      columns={columns}
      href={(r) => `/supply-chain/purchase-requests/${r.id}`}
      search={(r) => [r.requestNumber, r.salesOrder?.soNumber, r.requestedBy, r.department, r.project?.projectName, ...r.purchaseOrders.map((p) => p.poNumber), ...r.items.map((i) => i.description)]}
      searchHint="Search number, requester, or item"
      status={statusOf("PurchaseRequest")}
      date={{ label: "Request date", of: (r) => r.requestDate }}
      groups={[
        { key: "departemen", label: "Department", of: (r) => r.department ?? "" },
        { key: "proyek", label: "Project", of: (r) => r.project?.projectName ?? "" },
      ]}
      create={{ label: "New request", href: "/supply-chain/purchase-requests/new", area: ["warehouse"] }}
      remove={REMOVAL.PurchaseRequest}
      empty="Warehouse asks Purchasing for goods here: what an order is missing, or stock at its minimum level."
    />
  );
}
