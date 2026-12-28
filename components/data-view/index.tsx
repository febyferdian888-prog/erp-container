"use client";

import { Suspense, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Columns3, Download, List, Plus } from "lucide-react";
import { useCanEdit } from "@/components/permissions";
import { Button } from "@/components/ui/button";
import { ListSkeleton } from "@/components/ui/page-loading";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { ask } from "@/lib/dialog";
import { keepScroll, lastScroll, leaveTrail } from "@/lib/list-memory";
import { send, useRecords } from "@/lib/records";
import { describe } from "@/lib/removal";
import { toast } from "@/lib/toast";
import { useMedia } from "@/lib/use-media";
import { usePageTitle } from "@/lib/use-page-title";
import { Board } from "./board";
import { Cards } from "./cards";
import { downloadRows } from "./download";
import { bucketRows, groupsOf, sectionsOf, sortRows } from "./prepare";
import { SearchBar } from "./search-bar";
import { Table } from "./table";
import type { Column, DataViewProps, Row } from "./types";
import { useView } from "./use-view";

export { activeStatus, pick, statusOf } from "./types";
export type { Column, DataViewProps, FilterSection, GroupBy, Kpi, RowAction, StatusSource } from "./types";

const PAGE = 50;

/** One list screen: search, filters, groups, totals, table, cards on phones, and an optional status board. */
export function DataView<T extends Row>(props: DataViewProps<T>) {
  return <Suspense fallback={<ListSkeleton />}><Screen {...props} /></Suspense>;
}

function Screen<T extends Row>(props: DataViewProps<T>) {
  const { title, noun, url, columns, href, search, status, create, remove, kpis } = props;
  const boardFirst = props.board === "first";
  const { data: answer, error, loading, refreshing, reload } = useRecords<unknown>(url);
  const [take] = useState(() => props.rows);
  const data = useMemo(() => (answer === undefined ? undefined : take ? take(answer as never) : (answer as T[])), [answer, take]);
  const { view, patch, toggle } = useView(props.alias, boardFirst);
  const pathname = usePathname();
  const mayCreate = useCanEdit(create?.area ?? []);
  const mayRemove = useCanEdit(remove?.area ?? []);
  const wide = useMedia("(min-width: 1200px)");
  const medium = useMedia("(min-width: 1024px)");
  const phone = useMedia("(max-width: 767px)");
  const body = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  usePageTitle(title);

  // Column and filter definitions are constants of each page, so they are built once.
  const [sections] = useState(() => sectionsOf(props));
  const [groups] = useState(() => groupsOf(props));

  const rows = useMemo(() => data ?? [], [data]);
  const haystack = useMemo(() => new Map(rows.map((row) => [row.id, search(row).filter((v) => v !== null && v !== undefined).join(" ").toLowerCase()])), [rows, search]);
  const q = useDeferredValue(view.q);

  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const active = sections.map((s) => s.options.filter((o) => view.on.includes(o.key))).filter((o) => o.length > 0);
    return rows.filter((row) => {
      const text = haystack.get(row.id) ?? "";
      return words.every((w) => text.includes(w)) && active.every((options) => options.some((o) => o.test(row)));
    });
  }, [rows, haystack, q, sections, view.on]);

  const sorted = useMemo(() => {
    const sort = view.sort || props.defaultSort || "";
    const down = sort.startsWith("-");
    const key = down ? sort.slice(1) : sort;
    const order = new Map(status?.options.map((o, i) => [o.key, i]));
    const byStatus: Column<T> | undefined = status && { key: "status", label: "Status", kind: "number", value: (row) => order.get(status.of(row)) ?? 99 };
    return sortRows(found, key === "status" ? byStatus : columns.find((c) => c.key === key), down);
  }, [found, view.sort, props.defaultSort, columns, status]);

  const board = view.board && props.board !== false && groups.length > 0;
  const by = groups.find((g) => g.key === view.group) ?? (board ? groups[0] : undefined);
  const buckets = useMemo(() => (by ? bucketRows(sorted, by) : null), [sorted, by]);

  const pages = Math.max(1, Math.ceil(sorted.length / PAGE));
  const page = Math.min(view.page, pages);
  const paged = buckets ? sorted : sorted.slice((page - 1) * PAGE, page * PAGE);
  // Optional columns stay out of the way until at least one row fills them.
  const filled = useMemo(() => new Set(columns.filter((c) => !c.from || rows.some((row) => { const v = c.value(row); return v !== null && v !== undefined && v !== ""; })).map((c) => c.key)), [columns, rows]);
  const shown = columns.filter((c) => filled.has(c.key) && (!c.from || (c.from === "lg" ? medium : wide)));

  // Coming back from a document puts the list where it was left.
  const ready = !loading;
  useLayoutEffect(() => {
    const el = body.current;
    if (ready && el) el.scrollTop = lastScroll(pathname);
  }, [ready, pathname]);
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const onScroll = () => keepScroll(pathname, el.scrollTop);
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [pathname]);

  const turn = (to: number) => { patch({ page: to }); (phone ? window : body.current)?.scrollTo({ top: 0 }); };

  const onRemove = async (row: T) => {
    if (!remove) return;
    const { name, warn } = describe(remove, row);
    if (!(await ask({ title: `Delete ${name}?`, text: warn, confirm: "Delete", tone: "danger" }))) return;
    try {
      await send(`${remove.api}/${row.id}`, "DELETE");
      toast.success(`${name.charAt(0).toUpperCase()}${name.slice(1)} deleted`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const save = async () => {
    setSaving(true);
    const file = status ? [...columns, { key: "status", label: "Status", value: (row: T) => status.options.find((o) => o.key === status.of(row))?.label ?? status.of(row) }] : columns;
    try {
      await downloadRows(title, file, sorted);
    } catch {
      toast.error("The Excel file could not be created. Reload the page, then try again.");
    } finally {
      setSaving(false);
    }
  };

  const remember = () => { if (href) leaveTrail({ path: pathname, url: pathname + window.location.search, hrefs: (buckets ? buckets.flatMap((b) => b.rows) : sorted).map(href) }); };
  const pager = data && sorted.length > 0 && !buckets ? (
    <div className="pager">
      <span className="px-1">{(page - 1) * PAGE + 1}-{Math.min(page * PAGE, sorted.length)} / {sorted.length}</span>
      {pages > 1 && (
        <>
          <button type="button" className="nav-btn" aria-label="Previous page" disabled={page === 1} onClick={() => turn(page - 1)}><ChevronLeft size={17} aria-hidden="true" /></button>
          <button type="button" className="nav-btn" aria-label="Next page" disabled={page === pages} onClick={() => turn(page + 1)}><ChevronRight size={17} aria-hidden="true" /></button>
        </>
      )}
    </div>
  ) : null;
  const filtered = !!view.q || view.on.length > 0;
  const figures = data && data.length > 0 ? kpis?.(rows) : undefined;

  return (
    <div className="dv">
      <div className="cp">
        <div className="cp-left">
          {create && mayCreate && (
            <Button asChild><Link href={create.href} aria-label={create.label}><Plus size={16} aria-hidden="true" /><span className="max-md:hidden">{create.label}</span></Link></Button>
          )}
          <h1 className="cp-title">{title}</h1>
          {refreshing && <Spinner size={14} className="late text-ink-3" />}
        </div>
        <div className="cp-mid">
          <SearchBar view={view} patch={patch} toggle={toggle} sections={sections} groups={groups} hint={props.searchHint} noun={noun} />
        </div>
        <div className="cp-right">
          {props.tools}
          {!phone && pager}
          {sorted.length > 0 && (
            <button type="button" className="nav-btn max-md:hidden" aria-label="Download this list as Excel" title="Download this list as Excel" disabled={saving} onClick={save}>
              {saving ? <Spinner /> : <Download size={17} aria-hidden="true" />}
            </button>
          )}
          {props.board !== false && groups.length > 0 && (
            <div className="seg" role="group" aria-label="Display type">
              <button type="button" aria-label="List view" title="List view" aria-pressed={!view.board} onClick={() => patch({ board: false })}><List aria-hidden="true" /></button>
              <button type="button" aria-label="Board view" title="Board view" aria-pressed={view.board} onClick={() => patch({ board: true })}><Columns3 aria-hidden="true" /></button>
            </div>
          )}
        </div>
      </div>

      {figures && figures.length > 0 && (!board || boardFirst) && (
        <div className="kpis">
          {figures.map((k) => {
            const inside = <><span className="kpi-label">{k.label}</span><span className="kpi-value">{k.value}</span>{k.hint && <span className="kpi-hint">{k.hint}</span>}</>;
            return k.filter
              ? <button key={k.label} type="button" className="kpi" aria-pressed={view.on.includes(k.filter)} onClick={() => toggle(k.filter!)}>{inside}</button>
              : <div key={k.label} className="kpi">{inside}</div>;
          })}
        </div>
      )}

      {props.notice}
      {error && data && <p className="note" data-tone="warning" role="alert">This list may not be up to date. {error} <button type="button" className="link" onClick={reload}>Reload</button></p>}

      <div ref={body} className={board ? "dv-body kb-wrap" : "dv-body"} tabIndex={-1} aria-busy={loading || refreshing} onClickCapture={remember}>
        {loading && <TableSkeleton rows={14} cols={Math.min(columns.length, 6)} />}
        {error && !data && <ErrorState text={error} onRetry={reload} />}
        {data && rows.length === 0 && (
          <EmptyState title={`No ${noun} yet`} text={props.empty}>
            {create && mayCreate && <Button asChild><Link href={create.href}><Plus size={16} aria-hidden="true" />{create.label}</Link></Button>}
          </EmptyState>
        )}
        {data && rows.length > 0 && sorted.length === 0 && (
          <EmptyState title={`No matching ${noun}`} text={filtered ? "Try a shorter word, or remove some filters." : undefined}>
            <Button variant="outline" onClick={() => patch({ q: "", on: [] })}>Show all {noun}</Button>
          </EmptyState>
        )}
        {sorted.length > 0 && board && by && buckets && <Board columns={columns} status={status} by={by} buckets={buckets} href={href} onOpen={props.onOpen} card={props.card} actions={props.actions} />}
        {sorted.length > 0 && !board && phone && <><Cards columns={columns} status={status} rows={paged} buckets={buckets} href={href} onOpen={props.onOpen} /><div className="dv-end">{pager}</div></>}
        {sorted.length > 0 && !board && !phone && (
          <Table
            label={title}
            noun={noun}
            columns={shown}
            status={status}
            rows={paged}
            all={sorted}
            buckets={buckets}
            sort={view.sort || props.defaultSort || ""}
            onSort={(sort) => patch({ sort })}
            href={href}
            onOpen={props.onOpen}
            api={url.split("?")[0]}
            actions={props.actions}
            onRemove={remove && mayRemove ? onRemove : undefined}
          />
        )}
      </div>
    </div>
  );
}
