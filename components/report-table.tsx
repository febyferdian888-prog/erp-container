"use client";

import { Fragment, useState } from "react";
import { ArrowDown, ArrowUp, ChevronRight, Download } from "lucide-react";
import { downloadRows } from "@/components/data-view/download";
import { heading, plain, sortRows, total } from "@/components/data-view/prepare";
import type { Column } from "@/components/data-view/types";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/state";
import { cn } from "@/lib/utils";

const STEP = 50;

interface Props<T> {
  title: string;
  note?: React.ReactNode;
  columns: Column<T>[];
  rows: T[];
  keyOf: (row: T) => string;
  empty: string;
  /** What is behind a row; it opens under the row. */
  open?: (row: T) => React.ReactNode;
  /** Keeps the rows in the order they came, for lists where the order carries meaning. */
  ordered?: boolean;
  tools?: React.ReactNode;
  /** Saves something else than the rows on screen, such as the documents behind them. */
  onDownload?: () => Promise<void>;
  children?: React.ReactNode;
}

const numeric = <T,>(c: Column<T>) => c.kind === "money" || c.kind === "number";

/** One report as a table: sortable, totalled, and saved as Excel with the same numbers. */
export function ReportTable<T>({ title, note, columns, rows, keyOf, empty, open, ordered, tools, onDownload, children }: Props<T>) {
  const [sort, setSort] = useState("");
  const [shown, setShown] = useState(STEP);
  const [behind, setBehind] = useState<string | null>(null);
  const down = sort.startsWith("-");
  const key = down ? sort.slice(1) : sort;
  const sorted = sortRows(rows, columns.find((c) => c.key === key), down);
  const firstSum = columns.findIndex((c) => c.sum);
  const rest = sorted.length - shown;

  const head = (c: Column<T>) => {
    const active = c.key === key;
    if (ordered) return <th key={c.key} scope="col" className={numeric(c) ? "num" : undefined}>{heading(c)}</th>;
    return (
      <th key={c.key} scope="col" className={numeric(c) ? "num" : undefined} aria-sort={active ? (down ? "descending" : "ascending") : undefined}>
        <button type="button" className="sorter" onClick={() => setSort(!active ? (numeric(c) ? `-${c.key}` : c.key) : down === numeric(c) ? (down ? c.key : `-${c.key}`) : "")}>
          {heading(c)}{active && (down ? <ArrowDown aria-hidden="true" /> : <ArrowUp aria-hidden="true" />)}
        </button>
      </th>
    );
  };

  return (
    <section className="panel" aria-label={title}>
      <div className="panel-head">
        <div className="min-w-0">
          <h2 className="panel-title">{title}</h2>
          {note && <p className="panel-note">{note}</p>}
        </div>
        <div className="page-tools">
          {tools}
          {rows.length > 0 && <Button variant="outline" size="sm" onClick={() => void (onDownload ? onDownload() : downloadRows(title, columns, sorted))}><Download aria-hidden="true" />Download Excel</Button>}
        </div>
      </div>
      {children}
      {rows.length === 0 ? <EmptyState title={empty} /> : (
        <div className="lines-wrap flush">
          <table className="lines lines-read" aria-label={title}>
            <thead><tr>{columns.map(head)}</tr></thead>
            <tbody>
              {sorted.slice(0, shown).map((row) => {
                const id = keyOf(row);
                const inside = behind === id ? open?.(row) : null;
                return (
                  <Fragment key={id}>
                    <tr>
                      {columns.map((c, i) => <Cell key={c.key} column={c} row={row} opener={i === 0 && open ? { on: behind === id, press: () => setBehind(behind === id ? null : id) } : undefined} />)}
                    </tr>
                    {inside && <tr><td colSpan={columns.length} className="full">{inside}</td></tr>}
                  </Fragment>
                );
              })}
            </tbody>
            {firstSum > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={firstSum}>Total</td>
                  {columns.slice(firstSum).map((c) => (
                    <td key={c.key} data-label={c.label} className={cn(numeric(c) && "num", !c.sum && "blank")}>{c.sum && plain({ ...c, value: () => total(rows, c) }, rows[0])}</td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
      {rest > 0 && <div className="panel-foot"><Button variant="ghost" onClick={() => setShown(shown + STEP)}>Show {Math.min(rest, STEP)} more of {rest}</Button></div>}
    </section>
  );
}

function Cell<T>({ column: c, row, opener }: { column: Column<T>; row: T; opener?: { on: boolean; press: () => void } }) {
  const value = c.value(row);
  const blank = value === null || value === undefined || value === "" || value === 0;
  const content = c.show ? c.show(row) : plain(c, row);
  const tone = !c.show && numeric(c) ? (Number(value) < 0 ? "text-danger" : blank ? "text-ink-3" : "") : c.muted ? "text-ink-2" : "";
  return (
    <td data-label={c.label} className={cn(numeric(c) && "num", blank && !c.show && "blank")}>
      <div className={cn("cell", tone, c.kind === "date" && "whitespace-nowrap")}>
        {!opener ? content : c.show ? (
          <span className="opener">
            <button type="button" className="opener-icon" aria-expanded={opener.on} aria-label={`Details of ${plain(c, row)}`} onClick={opener.press}><ChevronRight aria-hidden="true" /></button>
            <span className="min-w-0">{content}</span>
          </span>
        ) : (
          <button type="button" className="opener" aria-expanded={opener.on} onClick={opener.press}><ChevronRight aria-hidden="true" />{content}</button>
        )}
      </div>
    </td>
  );
}
