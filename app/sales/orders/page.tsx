"use client";

import { DataView, type Column, type StatusSource } from "@/components/data-view";
import { rupiahShort } from "@/lib/format";
import { REMOVAL } from "@/lib/removal";
import { ACTIVE_ORDER_VALUE_LABEL } from "@/lib/sales-metrics";

interface SalesOrder {
  id: string;
  soNumber: string;
  poNumber: string;
  poDate: string;
  deliveryDate: string | null;
  progress?: { key: string; label: string };
  customer: { name: string; code: string };
  quotation: { number: string } | null;
  items: { partNumber: string | null; description: string; subtotal?: string }[];
}

const value = (o: SalesOrder) => o.items.reduce((sum, i) => sum + Number(i.subtotal ?? 0), 0);
// Same rule as the dashboard: an order is active until its progress is "done".
const active = (o: SalesOrder) => o.progress?.key !== "done" && o.progress?.key !== "cancelled";

const columns: Column<SalesOrder>[] = [
  { key: "number", label: "Number", value: (o) => o.soNumber },
  { key: "customer", label: "Customer", value: (o) => o.customer.name, grow: true },
  { key: "po", label: "Customer PO", value: (o) => o.poNumber },
  { key: "date", label: "PO date", kind: "date", value: (o) => o.poDate },
  { key: "delivery", label: "Planned delivery", kind: "date", value: (o) => o.deliveryDate, muted: true, from: "xl" },
  { key: "quotation", label: "Quotation", value: (o) => o.quotation?.number, muted: true, from: "xl" },
  { key: "total", label: "Value", kind: "money", value, sum: true },
];

const progress: StatusSource<SalesOrder> = {
  of: (o) => o.progress?.key ?? "needs_purchasing",
  text: (o) => o.progress?.label,
  options: [
    { key: "draft", label: "Draft", tone: "neutral" },
    { key: "needs_purchasing", label: "Needs purchasing", tone: "neutral" },
    { key: "partial_purchasing", label: "Partly purchased", tone: "warning" },
    { key: "waiting_vendor", label: "Awaiting vendor goods", tone: "info" },
    { key: "partial_received", label: "Goods partly arrived", tone: "info" },
    { key: "waiting_payment", label: "Awaiting payment", tone: "warning" },
    { key: "ready_to_ship", label: "Ready to ship", tone: "info" },
    { key: "partial_delivery", label: "Partly shipped", tone: "warning" },
    { key: "delivery_debt", label: "Back orders", tone: "warning" },
    { key: "waiting_delivery", label: "Awaiting delivery", tone: "warning" },
    { key: "waiting_handover", label: "Awaiting BASTP", tone: "info" },
    { key: "waiting_signature", label: "Awaiting signature", tone: "warning" },
    { key: "waiting_invoice", label: "Awaiting invoice", tone: "info" },
    { key: "done", label: "Completed", tone: "success" },
    { key: "cancelled", label: "Cancelled", tone: "danger" },
  ],
};

const alias = (params: URLSearchParams) => (params.get("status") === "active" ? ["berjalan"] : []);

export default function SalesOrdersPage() {
  return (
    <DataView<SalesOrder>
      title="Sales Orders"
      noun="orders"
      url="/api/sales-orders"
      columns={columns}
      href={(o) => `/sales/orders/${o.id}`}
      search={(o) => [o.soNumber, o.poNumber, o.customer.name, o.quotation?.number, ...o.items.flatMap((i) => [i.partNumber, i.description])]}
      searchHint="Search SO number, customer PO, or item"
      status={progress}
      date={{ label: "PO date", of: (o) => o.poDate }}
      filters={[{ label: "Order", options: [{ key: "berjalan", label: "In progress", test: active }] }]}
      groups={[{ key: "pelanggan", label: "Customer", of: (o) => o.customer.name }]}
      kpis={(rows) => {
        const open = rows.filter(active);
        const priced = rows.some((o) => o.items.some((i) => i.subtotal !== undefined));
        return [
          { label: "Orders in progress", value: String(open.length), filter: "berjalan" },
          { label: "Needs purchasing", value: String(rows.filter((o) => progress.of(o) === "needs_purchasing").length), filter: "needs_purchasing" },
          { label: "Awaiting invoice", value: String(rows.filter((o) => progress.of(o) === "waiting_invoice").length), filter: "waiting_invoice" },
          ...(priced ? [{ label: ACTIVE_ORDER_VALUE_LABEL, value: rupiahShort(open.reduce((sum, o) => sum + value(o), 0)), hint: "Not complete and not cancelled" }] : []),
        ];
      }}
      create={{ label: "New Sales Order", href: "/sales/orders/new", area: ["sales"] }}
      remove={REMOVAL.SalesOrder}
      alias={alias}
      empty="Create an order after the customer sends a PO. Start from the accepted quotation so its items and prices are filled in."
    />
  );
}
