"use client";

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { TableSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { Badge } from "@/components/ui/status-badge";
import { useParam, WorkPage } from "@/components/work";
import { LOG_ACTION, LOGGED, type LogItem } from "@/lib/activity";
import { counted, jumlah, tanggalJam } from "@/lib/format";
import { useLast, useRecords } from "@/lib/records";
import { cn } from "@/lib/utils";

const SIZE = 50;
const PAUSE_MS = 300;
const COLUMNS = 5;
const TYPES = Object.entries(LOGGED).map(([key, { label }]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label, "id"));

/** The server stores moments; a day picked here starts at midnight on this computer. */
const midnight = (day: string) => new Date(`${day}T00:00:00`).toISOString();

export default function AuditLogPage() {
  const [q, setQ] = useParam("q");
  const [type, setType] = useParam("jenis");
  const [action, setAction] = useParam("tindakan");
  const [from, setFrom] = useParam("dari");
  const [to, setTo] = useParam("sampai");
  const [at, setAt] = useParam("hal");
  const [typed, setTyped] = useState(q);
  const [open, setOpen] = useState<string | null>(null);
  const page = Math.max(1, Number(at) || 1);

  const query = new URLSearchParams({ limit: String(SIZE), offset: String((page - 1) * SIZE) });
  if (q) query.set("q", q);
  if (type) query.set("entityType", type);
  if (action) query.set("action", action);
  if (from) query.set("from", midnight(from));
  if (to) query.set("to", midnight(to));
  const { data, error, reload } = useRecords<{ total: number; rows: LogItem[] }>(`/api/audit-logs?${query}`);
  const shown = useLast(data);
  const pages = Math.max(1, Math.ceil((shown?.total ?? 0) / SIZE));
  const filtered = !!(q || type || action || from || to);

  useEffect(() => {
    if (typed.trim() === q) return;
    const timer = setTimeout(() => { setQ(typed.trim()); setAt(""); }, PAUSE_MS);
    return () => clearTimeout(timer);
  }, [typed, q, setQ, setAt]);

  const filter = (set: (value: string) => void) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { set(e.target.value); setAt(""); };
  const clear = () => { setTyped(""); for (const set of [setQ, setType, setAction, setFrom, setTo, setAt]) set(""); };
  const turn = (to: number) => { setAt(to === 1 ? "" : String(to)); setOpen(null); window.scrollTo({ top: 0 }); };

  return (
    <WorkPage title="Audit log" sub="Who changed what, and when. These entries are recorded automatically and cannot be edited in the app.">
      <div className="filters">
        <label className="panel-search">
          <Search aria-hidden="true" />
          <input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search number or name" aria-label="Search number or name in the audit log" autoComplete="off" spellCheck={false} />
        </label>
        <Select aria-label="Data type" value={type} onChange={filter(setType)}>
          <option value="">All data types</option>
          {TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </Select>
        <Select aria-label="Action" value={action} onChange={filter(setAction)}>
          <option value="">All actions</option>
          {Object.entries(LOG_ACTION).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
        </Select>
        <label className="filter-date">From<Input type="date" value={from} max={to || undefined} onChange={filter(setFrom)} /></label>
        <label className="filter-date">To<Input type="date" value={to} min={from || undefined} onChange={filter(setTo)} /></label>
        {filtered && <Button variant="ghost" onClick={clear}>Clear filters</Button>}
      </div>

      <section className={cn("panel under-tabs", !data && shown && "is-stale")} aria-label="Change log" aria-busy={!data && !error}>
        {error && !data ? <ErrorState text={error} onRetry={reload} /> : !shown ? <TableSkeleton rows={10} cols={4} /> : shown.rows.length === 0 ? (
          filtered
            ? <EmptyState title="No matches" text="No entries match these filters. Widen the dates or clear the filters."><Button variant="outline" onClick={clear}>Clear filters</Button></EmptyState>
            : <EmptyState title="No entries yet" text="Whenever someone creates, edits, or deletes data, an entry appears here." />
        ) : (
          <>
            <div className="lines-wrap flush">
              <table className="lines lines-read">
                <thead><tr><th scope="col">Data</th><th scope="col">Action</th><th scope="col">By</th><th scope="col">Time</th><th scope="col">Details</th></tr></thead>
                <tbody>
                  {shown.rows.map((row) => <Row key={row.id} row={row} open={open === row.id} onToggle={() => setOpen(open === row.id ? null : row.id)} />)}
                </tbody>
              </table>
            </div>
            {pages > 1 && (
              <div className="panel-foot">
                <div className="pager">
                  <span className="px-1">{jumlah((page - 1) * SIZE + 1)}-{jumlah(Math.min(page * SIZE, shown.total))} / {jumlah(shown.total)}</span>
                  <button type="button" className="nav-btn" aria-label="Newer entries" disabled={page <= 1} onClick={() => turn(page - 1)}><ChevronLeft size={17} aria-hidden="true" /></button>
                  <button type="button" className="nav-btn" aria-label="Older entries" disabled={page >= pages} onClick={() => turn(page + 1)}><ChevronRight size={17} aria-hidden="true" /></button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </WorkPage>
  );
}

function Row({ row, open, onToggle }: { row: LogItem; open: boolean; onToggle: () => void }) {
  const did = LOG_ACTION[row.action] ?? { label: row.action, tone: "neutral" as const };
  const kind = LOGGED[row.type]?.label ?? row.type;
  const more = row.changes.length > 0 || row.relinked.length > 0;
  return (
    <Fragment>
      <tr>
        <td><div className="cell">{row.href ? <Link href={row.href} className="link strong">{row.name || kind}</Link> : <span className="strong">{row.name || kind}</span>}{row.name && <span className="under">{kind}</span>}</div></td>
        <td data-label="Action"><div className="cell"><Badge tone={did.tone}>{did.label}</Badge></div></td>
        <td data-label="By"><div className="cell">{row.who}</div></td>
        <td data-label="Time"><div className="cell whitespace-nowrap">{tanggalJam(row.at)}</div></td>
        <td data-label="Details" className={cn(!more && "blank")}>
          <div className="cell">{more && <button type="button" className="link" aria-expanded={open} onClick={onToggle}>{open ? "Close" : `${counted(row.changes.length || row.relinked.length, "field")}`}</button>}</div>
        </td>
      </tr>
      {open && <tr><td colSpan={COLUMNS} className="full"><Changes of={row} /></td></tr>}
    </Fragment>
  );
}

function Changes({ of: row }: { of: LogItem }) {
  const both = row.action === "UPDATE";
  return (
    <div className="log-detail">
      {row.changes.length > 0 && (
        <table className="plain">
          <thead><tr><th scope="col">Field</th>{both ? <><th scope="col">Before</th><th scope="col">After</th></> : <th scope="col">Contents</th>}</tr></thead>
          <tbody>
            {row.changes.map((c) => (
              <tr key={c.label}>
                <td>{c.label}</td>
                {both ? <><td className="text-ink-2">{c.from || "empty"}</td><td>{c.to || "empty"}</td></> : <td>{c.to || c.from}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {row.relinked.length > 0 && <p className="under">Links to other data changed too: {row.relinked.join(", ")}.</p>}
    </div>
  );
}
