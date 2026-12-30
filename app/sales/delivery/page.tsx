"use client";

import { FileDown } from "lucide-react";
import { DataView, statusOf, type Column } from "@/components/data-view";
import { REMOVAL } from "@/lib/removal";

interface Delivery {
  id: string;
  deliveryNumber: string;
  customer: { name: string };
  salesOrder: { soNumber: string; poNumber: string } | null;
  deliveryDate: string;
  driverName: string | null;
  vehicleNumber: string | null;
  status: string;
}

const columns: Column<Delivery>[] = [
  { key: "number", label: "Number", value: (d) => d.deliveryNumber },
  { key: "customer", label: "Customer", value: (d) => d.customer.name, grow: true },
  { key: "so", label: "Sales Order", value: (d) => d.salesOrder?.soNumber },
  { key: "po", label: "Customer PO", value: (d) => d.salesOrder?.poNumber, muted: true, from: "lg" },
  { key: "date", label: "Delivery date", kind: "date", value: (d) => d.deliveryDate },
  { key: "driver", label: "Driver", value: (d) => d.driverName, muted: true, from: "xl" },
  { key: "vehicle", label: "Vehicle", value: (d) => d.vehicleNumber, muted: true, from: "xl" },
];

export default function DeliveriesPage() {
  return (
    <DataView<Delivery>
      title="Delivery orders"
      noun="delivery orders"
      url="/api/deliveries"
      columns={columns}
      href={(d) => `/sales/delivery/${d.id}`}
      search={(d) => [d.deliveryNumber, d.customer.name, d.salesOrder?.soNumber, d.salesOrder?.poNumber, d.driverName, d.vehicleNumber]}
      searchHint="Search number, customer, SO, or vehicle"
      status={statusOf("Delivery")}
      date={{ label: "Delivery date", of: (d) => d.deliveryDate }}
      groups={[{ key: "pelanggan", label: "Customer", of: (d) => d.customer.name }]}
      create={{ label: "New Delivery order", href: "/sales/delivery/new", area: ["warehouse"] }}
      actions={(d) => [{ label: "Download PDF", icon: FileDown, href: `/api/deliveries/${d.id}/pdf`, external: true }]}
      remove={REMOVAL.Delivery}
      empty="Delivery orders are created from a Sales Order when the goods are ready to ship. Open the order, then choose Create delivery order."
    />
  );
}
