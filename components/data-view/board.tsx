"use client";

import { useState } from "react";
import Link from "next/link";
import { rupiahShort } from "@/lib/format";
import type { Tone } from "@/lib/status";
import { amountText, shapeOf } from "./cards";
import type { Bucket } from "./prepare";
import { plain, total } from "./prepare";
import { RowMenu } from "./row-menu";
import { StatusCell } from "./table";
import type { Column, DataViewProps, GroupBy, Row, StatusSource } from "./types";

const STEP = 20;

interface Props<T extends Row> extends Pick<DataViewProps<T>, "href" | "onOpen" | "card" | "actions"> {
  columns: Column<T>[];
  status?: StatusSource<T>;
  by: GroupBy<T>;
  buckets: Bucket<T>[];
}

interface Lane<T> {
  label: string;
  rows: T[];
  tone?: Tone;
}

export function Board<T extends Row>({ columns, status, by, buckets, href, onOpen, card, actions }: Props<T>) {
  const [more, setMore] = useState<Record<string, number>>({});
  const { title, sub, amount, side, more: long } = shapeOf(columns);
  const rowsOf = (label: string) => buckets.find((b) => b.label === label)?.rows ?? [];
  const lanes: Lane<T>[] = status?.fixed && by.key === "status"
    ? status.options.map((o) => ({ label: o.label, rows: rowsOf(o.label), tone: o.tone }))
    : buckets.map((b) => ({ label: b.label, rows: b.rows, tone: by.tone?.(b.sample) }));

  const usual = (row: T) => (
    <>
      <span className="flex items-baseline justify-between gap-3">
        <span className="truncate text-[13.5px] font-bold">{title.show?.(row) ?? plain(title, row)}</span>
        {side && <span className="shrink-0 text-[12.5px] text-ink-3">{plain(side, row)}</span>}
      </span>
      {sub && <span className="mt-0.5 block truncate text-ink-2">{sub.show?.(row) ?? plain(sub, row)}</span>}
      {long && plain(long, row) && <span className="mt-0.5 block truncate text-ink-3" title={plain(long, row)}>{plain(long, row)}</span>}
      {amount && <span className="mt-2 block font-semibold">{amountText(amount, row)}</span>}
      {status && by.key !== "status" && <span className="mt-2 block"><StatusCell source={status} row={row} /></span>}
    </>
  );

  const tile = (row: T) => {
    const body = card ? card(row) : usual(row);
    const to = href?.(row);
    const menu = card ? actions?.(row) ?? [] : [];
    return (
      <div key={row.id} className="kb-card" data-menu={menu.length ? "" : undefined}>
        {to ? <Link href={to} prefetch={false} className="kb-open">{body}</Link> : onOpen ? <button type="button" className="kb-open" onClick={() => onOpen(row)}>{body}</button> : <div className="kb-open">{body}</div>}
        {menu.length > 0 && <div className="kb-menu"><RowMenu name={plain(title, row)} actions={menu} /></div>}
      </div>
    );
  };

  return (
    <div className="kb" style={{ "--cols": lanes.length } as React.CSSProperties}>
      {lanes.map((lane) => {
        const shown = more[lane.label] ?? STEP;
        return (
          <section key={lane.label} className="kb-col" aria-label={`${lane.label}, ${lane.rows.length}`}>
            <header className="kb-head">
              <div className="kb-name">
                <h2>{lane.label} <span className="font-medium text-ink-2">{lane.rows.length}</span></h2>
                {amount?.kind === "money" && lane.rows.some((row) => amount.value(row) != null) && <span className="kb-sum">{rupiahShort(total(lane.rows, amount))}</span>}
              </div>
              <div className="kb-bar" data-tone={lane.tone} />
            </header>
            {lane.rows.slice(0, shown).map(tile)}
            {!lane.rows.length && <p className="kb-none">Empty</p>}
            {lane.rows.length > shown && (
              <button type="button" className="btn btn-ghost kb-more" onClick={() => setMore({ ...more, [lane.label]: shown + STEP })}>Show {Math.min(STEP, lane.rows.length - shown)} more</button>
            )}
          </section>
        );
      })}
    </div>
  );
}
