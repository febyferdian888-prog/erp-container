"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { rupiah, rupiahShort } from "@/lib/format";
import type { Bucket } from "./prepare";
import { plain, total } from "./prepare";
import { StatusCell } from "./table";
import type { Column, Row, StatusSource } from "./types";

const STEP = 50;

interface Shape<T> {
  title: Column<T>;
  sub?: Column<T>;
  amount?: Column<T>;
  side?: Column<T>;
  more?: Column<T>;
}

/** Picks what a card shows from the same column list the table uses: whose document it is comes before what it says. */
export function shapeOf<T>(columns: Column<T>[]): Shape<T> {
  const rest = columns.slice(1);
  const amount = rest.find((c) => c.kind === "money" && c.sum) ?? rest.find((c) => c.kind === "money" || c.kind === "number");
  const long = rest.find((c) => c.grow);
  const sub = rest.find((c) => (!c.kind || c.kind === "text") && !c.muted && !c.from) ?? long;
  const more = long === sub ? undefined : long;
  const side = rest.find((c) => c.kind === "date") ?? rest.find((c) => c !== sub && c !== more && c !== amount && !c.from);
  return { title: columns[0], sub, amount, side, more };
}

export const amountText = <T,>(column: Column<T>, row: T) => (column.kind === "money" ? rupiah(column.value(row)) : <>{column.show?.(row) ?? plain(column, row)} {column.unit?.(row) ?? column.label.toLowerCase()}</>);

interface Props<T extends Row> {
  columns: Column<T>[];
  status?: StatusSource<T>;
  rows: T[];
  buckets: Bucket<T>[] | null;
  href?: (row: T) => string;
  onOpen?: (row: T) => void;
}

export function Cards<T extends Row>({ columns, status, rows, buckets, href, onOpen }: Props<T>) {
  const [open, setOpen] = useState<Record<string, number>>({});
  const shape = shapeOf(columns);

  const card = (row: T) => {
    const body = (
      <>
        <span className="mc-title">{shape.title.show?.(row) ?? plain(shape.title, row)}</span>
        <span className="mc-amount">{shape.amount && amountText(shape.amount, row)}</span>
        <span className="mc-sub">{shape.sub && (shape.sub.show?.(row) ?? plain(shape.sub, row))}</span>
        <span className="mc-side">{shape.side && plain(shape.side, row)}</span>
        {shape.more && plain(shape.more, row) && <span className="mc-more">{plain(shape.more, row)}</span>}
        {status && <span className="mc-tags"><StatusCell source={status} row={row} /></span>}
      </>
    );
    const to = href?.(row);
    if (to) return <Link key={row.id} href={to} prefetch={false} className="mc">{body}</Link>;
    return onOpen ? <button key={row.id} type="button" className="mc" onClick={() => onOpen(row)}>{body}</button> : <div key={row.id} className="mc">{body}</div>;
  };

  if (!buckets) return <div>{rows.map(card)}</div>;

  return (
    <div>
      {buckets.map((bucket) => {
        const shown = open[bucket.label] ?? 0;
        return (
          <div key={bucket.label}>
            <button type="button" className="mc-group" aria-expanded={shown > 0} onClick={() => setOpen({ ...open, [bucket.label]: shown ? 0 : STEP })}>
              <span className="flex min-w-0 items-center gap-2"><ChevronDown size={16} className={shown ? "text-ink-3" : "-rotate-90 text-ink-3"} aria-hidden="true" /><span className="truncate">{bucket.label}</span><span className="font-medium text-ink-2">{bucket.rows.length}</span></span>
              {shape.amount?.sum && shape.amount.kind === "money" && <span className="whitespace-nowrap">{rupiahShort(total(bucket.rows, shape.amount))}</span>}
            </button>
            {bucket.rows.slice(0, shown).map(card)}
            {shown > 0 && bucket.rows.length > shown && <button type="button" className="btn btn-ghost w-full" onClick={() => setOpen({ ...open, [bucket.label]: shown + STEP })}>Show {Math.min(STEP, bucket.rows.length - shown)} more</button>}
          </div>
        );
      })}
    </div>
  );
}
