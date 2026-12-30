"use client";

import { SlidersHorizontal } from "lucide-react";
import { useCanEdit } from "@/components/permissions";
import { DataView, type Column, type StatusSource } from "@/components/data-view";
import { askText } from "@/lib/dialog";
import { jumlah } from "@/lib/format";
import { change } from "@/lib/records";
import { toast } from "@/lib/toast";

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

async function setMinimum(s: StockRow) {
  const typed = await askText({
    title: `Minimum level of ${s.product.sku}`,
    text: `Warehouse is told to reorder when ${s.product.name} reaches this level. It is ${jumlah(s.minimumStock)} ${s.product.unit.code} now; 0 means no minimum.`,
    input: { label: `Minimum (${s.product.unit.code})`, placeholder: "10" },
    confirm: "Save minimum",
  });
  if (typed === null) return;
  const minimumStock = Number(typed.trim().replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(minimumStock) || minimumStock < 0) toast.error("Enter a number of zero or more.");
  else await change(`/api/stock/${s.id}`, "PUT", { minimumStock }, "Minimum level saved");
}

export default function StockPage() {
  const mayEdit = useCanEdit(["warehouse"]);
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
      actions={mayEdit ? (s) => [{ label: "Set minimum level", icon: SlidersHorizontal, onSelect: () => void setMinimum(s) }] : undefined}
      board={false}
      defaultSort="-quantity"
      kpis={(rows) => [
        { label: "Available", value: String(rows.filter((s) => status.of(s) === "tersedia").length), hint: "stock items", filter: "tersedia" },
        { label: "Low", value: String(rows.filter((s) => status.of(s) === "menipis").length), hint: "below the minimum level", filter: "menipis" },
        { label: "Out of stock", value: String(rows.filter((s) => status.of(s) === "habis").length), hint: "has a minimum level, none left", filter: "habis" },
        { label: "Empty", value: String(rows.filter((s) => status.of(s) === "kosong").length), hint: "no minimum level", filter: "kosong" },
      ]}
      create={{ label: "Stock movement", href: "/supply-chain/stock/movements/new", area: ["warehouse"] }}
      empty="Stock fills up when goods receipts are confirmed. For opening balances, use a stock movement."
    />
  );
}
