"use client";

import { DataView, type Column, type StatusSource } from "@/components/data-view";
import { jumlah, tanggalJam } from "@/lib/format";
import { MOVEMENT_REASON, word } from "@/lib/labels";

interface Movement {
  id: string;
  type: string;
  quantity: string;
  reason: string | null;
  createdAt: string;
  warehouse: { code: string; name: string };
  product: { sku: string; name: string };
  unit: { code: string };
}

const columns: Column<Movement>[] = [
  { key: "at", label: "Time", kind: "date", value: (m) => m.createdAt, show: (m) => tanggalJam(m.createdAt) },
  { key: "sku", label: "Code", value: (m) => m.product.sku, from: "lg" },
  { key: "name", label: "Item", value: (m) => m.product.name, grow: true },
  { key: "warehouse", label: "Warehouse", value: (m) => m.warehouse.name, muted: true },
  { key: "reason", label: "Reason", value: (m) => word(MOVEMENT_REASON, m.reason), muted: true, from: "lg" },
  { key: "quantity", label: "Quantity", kind: "number", value: (m) => m.quantity, show: (m) => `${m.type === "ADJUSTMENT" && Number(m.quantity) > 0 ? "+" : ""}${jumlah(m.quantity)}`, unit: (m) => m.unit.code },
  { key: "unit", label: "Unit", value: (m) => m.unit.code, muted: true },
];

const status: StatusSource<Movement> = {
  of: (m) => m.type,
  options: [
    { key: "IN", label: "In", tone: "success" },
    { key: "OUT", label: "Out", tone: "warning" },
    { key: "ADJUSTMENT", label: "Adjustment", tone: "info" },
  ],
};

export default function StockMovementsPage() {
  return (
    <DataView<Movement>
      title="Stock movements"
      noun="movements"
      url="/api/stock-movements"
      columns={columns}
      search={(m) => [m.product.sku, m.product.name, m.warehouse.name, word(MOVEMENT_REASON, m.reason)]}
      searchHint="Search code, item, or reason"
      status={status}
      date={{ label: "Date", of: (m) => m.createdAt }}
      groups={[
        { key: "barang", label: "Item", of: (m) => m.product.name },
        { key: "gudang", label: "Warehouse", of: (m) => m.warehouse.name },
      ]}
      board={false}
      create={{ label: "New movement", href: "/supply-chain/stock/movements/new", area: ["purchasing"] }}
      empty="Every stock in, stock out, and count adjustment is recorded here."
    />
  );
}
