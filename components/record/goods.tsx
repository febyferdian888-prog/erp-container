"use client";

import { useState } from "react";
import { MessageSquarePlus } from "lucide-react";
import { Input, Textarea } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { jumlah, nominal } from "@/lib/format";
import type { LineColumn } from "./lines";
import { PartField, type Part } from "./part-field";

export interface Goods {
  partNumber: string;
  description: string;
  quantity: number;
  unit: string;
}

export interface PricedGoods extends Goods {
  unitPrice: number;
  /** Stored, not recomputed on screen, so an old document keeps the amount it was saved with. */
  subtotal: number;
}

export const newGoods: Goods = { partNumber: "", description: "", quantity: 1, unit: "pcs" };
export const newPriced: PricedGoods = { ...newGoods, unitPrice: 0, subtotal: 0 };

export const times = (quantity: number, unitPrice: number) => Math.round(quantity * unitPrice * 100) / 100;
export const sumOf = (lines: { subtotal: number }[]) => lines.reduce((s, l) => s + l.subtotal, 0);

interface ServerLine {
  partNumber?: string | null;
  description: string;
  quantity: string | number;
  unit?: string | null;
  unitPrice?: string | number;
  subtotal?: string | number;
}

/** A line as the server sends it, ready for editing. */
export const goodsOf = (item: ServerLine): Goods => ({ partNumber: item.partNumber ?? "", description: item.description, quantity: Number(item.quantity), unit: item.unit || "pcs" });
export const pricedOf = (item: ServerLine): PricedGoods => ({ ...goodsOf(item), unitPrice: Number(item.unitPrice ?? 0), subtotal: Number(item.subtotal ?? Number(item.quantity) * Number(item.unitPrice ?? 0)) });

/** Text that wraps instead of scrolling sideways; Enter does not add a line. */
export function LineText(props: React.ComponentProps<typeof Textarea>) {
  return <Textarea rows={1} {...props} className="autosize" onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />;
}

/** A name the user typed is kept; an empty one, or the old product's own name, follows the new part. */
export const renames = (description: string, before?: Part) => !description.trim() || description === before?.name;

export const partColumn = <L extends Goods>(): LineColumn<L> => ({
  label: "Part number",
  width: "200px",
  cell: (line, put) => (
    <PartField
      value={line.partNumber}
      onChange={(partNumber, part, before) => put({ partNumber, ...(part && renames(line.description, before) ? { description: part.name, unit: part.unit?.code ?? line.unit } : {}) } as Partial<L>)}
    />
  ),
});

interface Extra<L> {
  key: keyof L & string;
  label: string;
}

/** Name of the goods, with optional smaller lines below it. */
export const nameColumn = <L extends Goods>(...extra: Extra<L>[]): LineColumn<L> => ({
  label: "Item name",
  full: true,
  cell: (line, put, i) => <NameCell line={line} put={put} row={i + 1} extra={extra} />,
});

function NameCell<L extends Goods>({ line, put, row, extra }: { line: L; put: (patch: Partial<L>) => void; row: number; extra: Extra<L>[] }) {
  const [open, setOpen] = useState(false);
  const shown = extra.filter((x) => open || line[x.key]);
  const what = extra.map((x) => x.label.toLowerCase()).join(" and ");
  return (
    <div className="line-name">
      <LineText value={line.description} aria-label={`Item name, line ${row}`} placeholder="Item or service name" onChange={(e) => put({ description: e.target.value } as Partial<L>)} />
      {shown.map((x, at) => (
        <LineText key={x.key} autoFocus={open && !line[x.key] && at === 0} value={(line[x.key] as string) ?? ""} aria-label={`${x.label}, line ${row}`} placeholder={x.label} data-minor="" onChange={(e) => put({ [x.key]: e.target.value } as unknown as Partial<L>)} />
      ))}
      {shown.length < extra.length && (
        <button type="button" className="line-more" aria-label={`Add ${what}, line ${row}`} title={`Add ${what}`} onClick={() => setOpen(true)}><MessageSquarePlus aria-hidden="true" /></button>
      )}
    </div>
  );
}

export const quantityColumn = <L extends Goods>(label = "Quantity"): LineColumn<L> => ({
  label,
  width: "80px",
  num: true,
  cell: (line, put) => <NumberInput value={line.quantity} onValue={(quantity) => put({ quantity, ...("unitPrice" in line ? { subtotal: times(quantity, line.unitPrice as number) } : {}) } as Partial<L>)} />,
});

export const unitColumn = <L extends Goods>(): LineColumn<L> => ({
  label: "Unit",
  width: "72px",
  cell: (line, put) => <Input value={line.unit} onChange={(e) => put({ unit: e.target.value } as Partial<L>)} />,
});

export const priceColumn = <L extends PricedGoods>(label = "Unit price (Rp)"): LineColumn<L> => ({
  label,
  width: "136px",
  num: true,
  cell: (line, put) => <NumberInput money value={line.unitPrice} onValue={(unitPrice) => put({ unitPrice, subtotal: times(line.quantity, unitPrice) } as Partial<L>)} />,
});

export const amountColumn = <L extends { subtotal: number }>(label = "Total (Rp)"): LineColumn<L> => ({
  label,
  width: "128px",
  num: true,
  cell: (line) => <span className="cell strong block">{nominal(line.subtotal)}</span>,
});

/** Goods and prices as text, for lines that follow from another document. */
export const FIXED_GOODS: LineColumn<PricedGoods>[] = [
  { label: "Item", full: true, cell: (l) => <div className="cell">{l.description}{l.partNumber && <span className="block text-ink-2">{l.partNumber}</span>}</div> },
  { label: "Quantity", width: "120px", num: true, cell: (l) => <span className="cell block">{jumlah(l.quantity)} {l.unit}</span> },
  { label: "Unit price (Rp)", width: "136px", num: true, cell: (l) => <span className="cell block">{nominal(l.unitPrice)}</span> },
  amountColumn<PricedGoods>(),
];

/** Finds the first line that cannot be saved yet, and says why. */
export function lineTrouble(lines: Goods[], { part }: { part?: boolean } = {}) {
  if (!lines.length) return "Add at least one item.";
  for (const [i, line] of lines.entries()) {
    const name = line.description.trim();
    if (!name) return `Line ${i + 1} has no item name.`;
    if (part && !line.partNumber.trim()) return `Line ${i + 1} (${name}) has no part number. Choose one from the product list, or register the item first.`;
    if (line.quantity <= 0) return `The quantity on line ${i + 1} (${name}) is still 0.`;
  }
}
