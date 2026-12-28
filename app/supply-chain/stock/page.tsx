"use client";

import { DataView, type Column, type StatusSource } from "@/components/data-view";

interface StockRow {
  id: string;
  quantity: string;
  minimumStock: string;
  warehouse: { id: string; code: string; name: string };
  product: { id: string; sku: string; name: string; unit: { code: string } };
}

const columns: Column<StockRow>[] = [
  { key: "sku", label: "Code", value: (s) => s.product.sku },
  { key: "name", label: "Item", value: (s) => s.product.name, grow: true },
  { key: "warehouse", label: "Warehouse", value: (s) => s.warehouse.name, muted: true },
  { key: "quantity", label: "Quantity", kind: "number", value: (s) => s.quantity, unit: (s) => s.product.unit.code },
  { key: "unit", label: "Unit", value: (s) => s.product.unit.code, muted: true },
  { key: "minimum", label: "Minimum level", kind: "number", value: (s) => Number(s.minimumStock) || null, muted: true, from: "lg" },
];

const status: StatusSource<StockRow> = {
  of: (s) => {
    const qty = Number(s.quantity);
    const min = Number(s.minimumStock);
    if (min > 0 && qty <= min) return qty <= 0 ? "habis" : "menipis";
    return qty > 0 ? "tersedia" : "kosong";
  },
  options: [
    { key: "tersedia", label: "Available", tone: "success" },
    { key: "menipis", label: "Low", tone: "warning" },
    { key: "habis", label: "Out of stock", tone: "danger" },
    { key: "kosong", label: "Empty", tone: "neutral" },
  ],
};

export default function StockPage() {
  return (
    <DataView<StockRow>
      title="Stock"
      noun="stock items"
      url="/api/stock"
      columns={columns}
      href={(s) => `/operational/products/${s.product.id}`}
      search={(s) => [s.product.sku, s.product.name, s.warehouse.name]}
      searchHint="Search code, item name, or warehouse"
      status={status}
      groups={[{ key: "gudang", label: "Warehouse", of: (s) => s.warehouse.name }]}
      board={false}
      defaultSort="-quantity"
      kpis={(rows) => [
        { label: "Available", value: String(rows.filter((s) => status.of(s) === "tersedia").length), hint: "stock items", filter: "tersedia" },
        { label: "Low", value: String(rows.filter((s) => status.of(s) === "menipis").length), hint: "below the minimum level", filter: "menipis" },
        { label: "Out of stock", value: String(rows.filter((s) => status.of(s) === "habis").length), hint: "has a minimum level, none left", filter: "habis" },
        { label: "Empty", value: String(rows.filter((s) => status.of(s) === "kosong").length), hint: "no minimum level", filter: "kosong" },
      ]}
      create={{ label: "Stock movement", href: "/supply-chain/stock/movements/new", area: ["purchasing"] }}
      empty="Stock fills up when goods receipts are confirmed. For opening balances, use a stock movement."
    />
  );
}
