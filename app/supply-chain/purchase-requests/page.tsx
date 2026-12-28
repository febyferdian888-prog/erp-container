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
  items: { description?: string; quantity: string; estimatedPrice: string }[];
  purchaseOrders: { id: string; poNumber: string }[];
}

const columns: Column<PurchaseRequest>[] = [
  { key: "number", label: "Number", value: (r) => r.requestNumber },
  { key: "by", label: "Requested by", value: (r) => r.requestedBy, grow: true },
  { key: "department", label: "Department", value: (r) => r.department, from: "lg" },
  { key: "project", label: "Project", value: (r) => r.project?.projectName, muted: true, from: "xl" },
  { key: "date", label: "Date", kind: "date", value: (r) => r.requestDate },
  { key: "po", label: "PO", value: (r) => r.purchaseOrders.map((p) => p.poNumber).join(", "), muted: true, from: "lg" },
  { key: "total", label: "Estimate", kind: "money", value: (r) => r.items.reduce((sum, i) => sum + Number(i.quantity) * Number(i.estimatedPrice), 0), sum: true },
];

export default function PurchaseRequestsPage() {
  return (
    <DataView<PurchaseRequest>
      title="Purchase Requests"
      noun="purchase requests"
      url="/api/purchase-requests"
      columns={columns}
      href={(r) => `/supply-chain/purchase-requests/${r.id}`}
      search={(r) => [r.requestNumber, r.requestedBy, r.department, r.project?.projectName, ...r.purchaseOrders.map((p) => p.poNumber), ...r.items.map((i) => i.description)]}
      searchHint="Search number, requester, or item"
      status={statusOf("PurchaseRequest")}
      date={{ label: "Request date", of: (r) => r.requestDate }}
      groups={[
        { key: "departemen", label: "Department", of: (r) => r.department ?? "" },
        { key: "proyek", label: "Project", of: (r) => r.project?.projectName ?? "" },
      ]}
      create={{ label: "New request", href: "/supply-chain/purchase-requests/new", area: ["purchasing"] }}
      remove={REMOVAL.PurchaseRequest}
      empty="Workshop and office needs are requested here, approved, then turned into Purchase Orders."
    />
  );
}
