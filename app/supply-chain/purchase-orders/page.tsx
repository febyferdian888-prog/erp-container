"use client";

import { FileDown } from "lucide-react";
import { DataView, type Column, type StatusSource } from "@/components/data-view";
import { REMOVAL } from "@/lib/removal";

interface PurchaseOrder {
  id: string;
  poNumber: string;
  poDate: string;
  deliveryDate: string | null;
  status: string;
  supplier: { name: string; code: string };
  salesOrder: { id: string; soNumber: string } | null;
  salesOrders?: { id: string; soNumber: string }[];
  stage?: { key: string; label: string; next: string };
  items: { description: string; subtotal: string }[];
}

const orders = (p: PurchaseOrder) => (p.salesOrders?.length ? p.salesOrders : p.salesOrder ? [p.salesOrder] : []).map((s) => s.soNumber);

const stage: StatusSource<PurchaseOrder> = {
  of: (p) => p.stage?.key ?? p.status,
  text: (p) => p.stage?.label,
  options: [
    { key: "needs_approval", label: "Draft, not submitted", tone: "neutral" },
    { key: "awaiting_approval", label: "Waiting for approval", tone: "warning" },
    { key: "approved", label: "Approved, not sent", tone: "info" },
    { key: "needs_dp", label: "Needs DP", tone: "warning" },
    { key: "dp_awaiting_vendor_bill", label: "Awaiting DP bill", tone: "warning" },
    { key: "dp_pending", label: "Awaiting DP payment", tone: "warning" },
    { key: "awaiting_vendor", label: "Sent to vendor", tone: "info" },
    { key: "awaiting_goods", label: "Awaiting goods", tone: "info" },
    { key: "partial_received", label: "Goods partly arrived", tone: "warning" },
    { key: "needs_bill", label: "Goods received, not billed", tone: "info" },
    { key: "awaiting_payment", label: "Awaiting final payment", tone: "warning" },
    { key: "paid", label: "Paid", tone: "success" },
    { key: "cancelled", label: "Cancelled", tone: "danger" },
  ],
};

const columns: Column<PurchaseOrder>[] = [
  { key: "number", label: "Number", value: (p) => p.poNumber },
  { key: "vendor", label: "Vendor", value: (p) => p.supplier.name },
  { key: "next", label: "Next step", value: (p) => (p.stage?.next === "-" ? "" : p.stage?.next), grow: true, muted: true },
  { key: "so", label: "Sales Order", value: (p) => orders(p).join(", "), from: "lg" },
  { key: "date", label: "Date", kind: "date", value: (p) => p.poDate },
  { key: "delivery", label: "Goods arrival", kind: "date", value: (p) => p.deliveryDate, muted: true, from: "xl" },
  { key: "total", label: "Value", kind: "money", value: (p) => p.items.reduce((sum, i) => sum + Number(i.subtotal), 0), sum: true },
];

export default function PurchaseOrdersPage() {
  return (
    <DataView<PurchaseOrder>
      title="Purchase Orders"
      noun="Purchase Orders"
      url="/api/purchase-orders"
      columns={columns}
      href={(p) => `/supply-chain/purchase-orders/${p.id}`}
      search={(p) => [p.poNumber, p.supplier.name, ...orders(p), ...p.items.map((i) => i.description)]}
      searchHint="Search number, vendor, SO, or item"
      status={stage}
      date={{ label: "PO date", of: (p) => p.poDate }}
      groups={[{ key: "vendor", label: "Vendor", of: (p) => p.supplier.name }]}
      create={{ label: "New Purchase Order", href: "/supply-chain/purchase-orders/new", area: ["purchasing"] }}
      actions={(p) => [{ label: "Download PDF", icon: FileDown, href: `/api/purchase-orders/${p.id}/pdf`, external: true }]}
      remove={REMOVAL.PurchaseOrder}
      empty="Choose items from Sales Orders in the Procurement workspace to create a PO, or create one yourself."
    />
  );
}
