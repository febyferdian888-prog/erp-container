"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/status-badge";
import { jumlah, nominal } from "@/lib/format";
import { warm } from "@/lib/records";
import type { Bucket } from "./prepare";
import { heading, plain, total } from "./prepare";
import { RowMenu } from "./row-menu";
import type { Column, Row, RowAction, StatusSource } from "./types";

export interface RowTools<T> {
  href?: (row: T) => string;
  onOpen?: (row: T) => void;
  /** Endpoint of the list; a row being pointed at has its record fetched ahead. */
  api?: string;
  actions?: (row: T) => RowAction[];
  onRemove?: (row: T) => void;
}

const numeric = <T,>(c: Column<T>) => c.kind === "money" || c.kind === "number";
const STEP = 50;

export function StatusCell<T>({ source, row }: { source: StatusSource<T>; row: T }) {
  const key = source.of(row);
  const option = source.options.find((o) => o.key === key);
  return <Badge tone={option?.tone}>{source.text?.(row) || option?.label || key}</Badge>;
}

interface Props<T extends Row> extends RowTools<T> {
  label: string;
  noun: string;
  columns: Column<T>[];
  status?: StatusSource<T>;
  rows: T[];
  all: T[];
  buckets: Bucket<T>[] | null;
  sort: string;
  onSort: (sort: string) => void;
}

export function Table<T extends Row>({ label, noun, columns, status, rows, all, buckets, sort, onSort, ...tools }: Props<T>) {
  const [open, setOpen] = useState<Record<string, number>>({});
  const menu = !!tools.actions || !!tools.onRemove;
  const width = columns.length + (status ? 1 : 0) + (menu ? 1 : 0);
  const firstSum = columns.findIndex((c) => c.sum);
  const lead = firstSum > 0 ? firstSum : width;

  const sums = (of: T[]) => (firstSum > 0 ? (
    <>
      {columns.slice(firstSum).map((c) => <td key={c.key} className={numeric(c) ? "num" : undefined}>{c.sum ? (c.kind === "money" ? nominal(total(of, c)) : jumlah(total(of, c))) : null}</td>)}
      {status && <td />}
      {menu && <td />}
    </>
  ) : null);

  const head = (key: string, text: string, className?: string) => {
    const active = sort === key || sort === `-${key}`;
    const down = sort === `-${key}`;
    return (
      <th key={key} scope="col" className={className} aria-sort={active ? (down ? "descending" : "ascending") : undefined}>
        <button type="button" onClick={() => onSort(!active ? key : down ? "" : `-${key}`)}>
          {text}{active && (down ? <ArrowDown aria-hidden="true" /> : <ArrowUp aria-hidden="true" />)}
        </button>
      </th>
    );
  };

  return (
    <table className="dt" aria-label={label}>
      <thead>
        <tr>
          {columns.map((c) => head(c.key, heading(c), numeric(c) ? "num" : undefined))}
          {status && head("status", "Status")}
          {menu && <th scope="col"><span className="sr-only">Action</span></th>}
        </tr>
      </thead>
      <tbody>
        {!buckets && rows.map((row) => <Line key={row.id} row={row} columns={columns} status={status} menu={menu} {...tools} />)}
        {buckets?.map((bucket) => {
          const shown = open[bucket.label] ?? 0;
          return (
            <Fragment key={bucket.label}>
              <tr className="group">
                <td colSpan={lead}>
                  <button type="button" aria-expanded={shown > 0} onClick={() => setOpen({ ...open, [bucket.label]: shown ? 0 : STEP })}>
                    <ChevronDown aria-hidden="true" />{bucket.label}<span className="font-medium text-ink-2">{bucket.rows.length}</span>
                  </button>
                </td>
                {sums(bucket.rows)}
              </tr>
              {bucket.rows.slice(0, shown).map((row) => <Line key={row.id} row={row} columns={columns} status={status} menu={menu} {...tools} />)}
              {shown > 0 && bucket.rows.length > shown && (
                <tr><td colSpan={width}><button type="button" className="btn btn-link" onClick={() => setOpen({ ...open, [bucket.label]: shown + STEP })}>Show {Math.min(STEP, bucket.rows.length - shown)} more</button></td></tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
      {firstSum > 0 && (
        <tfoot><tr><td colSpan={lead}><span>Total {all.length} {all.length === 1 ? noun.replace(/ies$/, "y").replace(/s$/, "") : noun}</span></td>{sums(all)}</tr></tfoot>
      )}
    </table>
  );
}

function Line<T extends Row>({ row, columns, status, menu, href, onOpen, api, actions, onRemove }: { row: T; columns: Column<T>[]; status?: StatusSource<T>; menu: boolean } & RowTools<T>) {
  const router = useRouter();
  const to = href?.(row);
  const name = plain(columns[0], row);

  const ahead = () => {
    if (!to) return;
    router.prefetch(to);
    if (api && to.endsWith(`/${row.id}`)) warm(`${api}/${row.id}`);
  };

  const open = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("a, button, [role=menu]") || window.getSelection()?.toString()) return;
    if (!to) onOpen?.(row);
    else if (e.ctrlKey || e.metaKey) window.open(to, "_blank", "noopener");
    else router.push(to);
  };

  return (
    <tr data-open={to || onOpen ? "" : undefined} onClick={open} onPointerEnter={to ? ahead : undefined}>
      {columns.map((c, i) => {
        const content = c.show ? c.show(row) : plain(c, row);
        const cls = [numeric(c) && "num", c.grow && "grow", c.muted && "muted"].filter(Boolean).join(" ") || undefined;
        if (i === 0) return <td key={c.key} className={cls}>{to ? <Link href={to} prefetch={false} className="doc" onFocus={ahead}>{content}</Link> : onOpen ? <button type="button" className="doc" onClick={() => onOpen(row)}>{content}</button> : <span className="doc">{content}</span>}</td>;
        return <td key={c.key} className={cls}>{c.grow ? <span className="clip" title={plain(c, row)}>{content}</span> : <span className="cell" title={c.show ? undefined : plain(c, row)}>{content}</span>}</td>;
      })}
      {status && <td><StatusCell source={status} row={row} /></td>}
      {menu && <td className="row-menu"><RowMenu name={name} actions={actions?.(row) ?? []} onRemove={onRemove && (() => onRemove(row))} /></td>}
    </tr>
  );
}
