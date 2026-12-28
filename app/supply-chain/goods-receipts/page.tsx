"use client";

import { FileDown } from "lucide-react";
import { DataView, statusOf, type Column, type StatusSource } from "@/components/data-view";
import { REMOVAL } from "@/lib/removal";

interface GoodsReceipt {
  id: string;
  receiptNumber: string;
  receiptDate: string;
  status: string;
  autoCreated: boolean;
  stockApplied: boolean;
  purchaseOrder: { poNumber: string; supplier: { name: string } };
  warehouse: { name: string } | null;
  items: { description?: string }[];
}

const unchecked = (g: GoodsReceipt) => g.autoCreated && !g.stockApplied;

const columns: Column<GoodsReceipt>[] = [
  { key: "number", label: "Number", value: (g) => g.receiptNumber },
  { key: "vendor", label: "Vendor", value: (g) => g.purchaseOrder.supplier.name, grow: true },
  { key: "po", label: "PO", value: (g) => g.purchaseOrder.poNumber },
  { key: "date", label: "Date received", kind: "date", value: (g) => g.receiptDate },
  { key: "warehouse", label: "Warehouse", value: (g) => g.warehouse?.name, muted: true, from: "lg" },
  { key: "items", label: "Item types", kind: "number", value: (g) => g.items.length },
];

// Receipts entered by hand used to stay "draft" although their goods were already in stock.
const status: StatusSource<GoodsReceipt> = { ...statusOf<GoodsReceipt>("GoodsReceipt"), of: (g) => (g.stockApplied && g.status === "draft" ? "received" : g.status), text: (g) => (unchecked(g) ? "Needs checking" : null) };

export default function GoodsReceiptsPage() {
  return (
    <DataView<GoodsReceipt>
      title="Goods receipts"
      noun="goods receipts"
      url="/api/goods-receipts"
      columns={columns}
      href={(g) => `/supply-chain/goods-receipts/${g.id}`}
      search={(g) => [g.receiptNumber, g.purchaseOrder.poNumber, g.purchaseOrder.supplier.name, ...g.items.map((i) => i.description)]}
      searchHint="Search number, PO, vendor, or item"
      status={status}
      date={{ label: "Date received", of: (g) => g.receiptDate }}
      filters={[{ label: "Inspections", options: [{ key: "perlu-dicek", label: "Needs checking, not in stock yet", test: unchecked }] }]}
      groups={[{ key: "vendor", label: "Vendor", of: (g) => g.purchaseOrder.supplier.name }]}
      create={{ label: "New goods receipt", href: "/supply-chain/goods-receipts/new", area: ["purchasing"] }}
      actions={(g) => [{ label: "Download PDF", icon: FileDown, href: `/api/goods-receipts/${g.id}/pdf`, external: true }]}
      remove={REMOVAL.GoodsReceipt}
      empty="Goods receipts are created from a Purchase Order when vendor goods arrive. Stock goes up only after the quantities are confirmed."
    />
  );
}
