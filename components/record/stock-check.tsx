"use client";

import Link from "next/link";
import { useCanEdit } from "@/components/permissions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/status-badge";
import { counted, jumlah } from "@/lib/format";
import { useRecords } from "@/lib/records";
import type { LineStock } from "@/lib/stock-check";
import { Section } from "./fields";
import { Lines, type LineColumn } from "./lines";

export interface OrderStockState {
  applies: boolean;
  waived: boolean;
  lines: (LineStock & { drafted: number })[];
}

export const useOrderStock = (id: string | undefined) => useRecords<OrderStockState>(id ? `/api/sales-orders/${id}/stock` : null);

type Row = OrderStockState["lines"][number];
const figure = (label: string, of: (l: Row) => number): LineColumn<Row> => ({ label, width: "104px", num: true, cell: (l) => <span className="cell block">{of(l) ? jumlah(of(l)) : "-"}</span> });
const COLUMNS: LineColumn<Row>[] = [
  { label: "Item", full: true, cell: (l) => <div className="cell">{l.description}{l.partNumber && <span className="block text-ink-2">{l.partNumber}</span>}</div> },
  figure("Ordered", (l) => l.quantity),
  figure("Shipped", (l) => l.issued),
  figure("In stock", (l) => l.ready),
  figure("Coming", (l) => l.coming),
  { label: "Missing", width: "104px", num: true, cell: (l) => <span className="cell block">{l.short > 0 ? <Badge tone="warning">{jumlah(l.short)}</Badge> : "-"}</span> },
];

/** Stock check of an order: hand over what is in the warehouse, request what is missing. */
export function StockCheck({ id, stock }: { id: string; stock: OrderStockState | undefined }) {
  const mayRequest = useCanEdit(["warehouse"]);
  if (!stock?.applies || !stock.lines.some((l) => l.quantity > l.issued)) return null;
  const short = stock.lines.filter((l) => l.short > 0).length;
  const note = stock.waived ? "Goods for this order may leave without stock on record."
    : short ? `${counted(short, "item")} not in stock and not requested yet.${mayRequest ? "" : " Warehouse requests these from Purchasing."}`
    : stock.lines.some((l) => l.coming > 0) ? "The missing goods are requested or on order." : "Everything left to deliver is in the warehouse.";
  return (
    <Section title="Stock check" note={note} tools={short > 0 && mayRequest ? <Button asChild size="sm" variant="soft"><Link href={`/supply-chain/purchase-requests/new?soId=${id}`}>Request missing items</Link></Button> : undefined}>
      <Lines label="Stock check" lines={stock.lines} columns={COLUMNS} />
    </Section>
  );
}
