"use client";

import { useDeferredValue, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { TableSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { jumlah } from "@/lib/format";
import { usePageTitle } from "@/lib/use-page-title";
import { cn } from "@/lib/utils";

const STEP = 20;
const SEARCH_FROM = 6;

export function WorkPage({ title, sub, tools, size, children }: { title: string; sub?: React.ReactNode; tools?: React.ReactNode; size?: "narrow" | "mid"; children: React.ReactNode }) {
  usePageTitle(title);
  return (
    <div className={cn("page", size && `page-${size}`)}>
      <header className="page-head">
        <div>
          <h1 className="page-title">{title}</h1>
          {sub && <p className="page-sub">{sub}</p>}
        </div>
        {tools && <div className="page-tools">{tools}</div>}
      </header>
      {children}
    </div>
  );
}

/** One choice kept in the address bar, so a link can open it and going back restores it. Without `options` any text is accepted. */
export function useParam(name: string, options?: readonly string[]) {
  const params = useSearchParams();
  const pathname = usePathname();
  const usual = options?.[0] ?? "";
  const asked = params.get(name);
  const value = asked && (!options || options.includes(asked)) ? asked : usual;
  const change = (next: string) => {
    const query = new URLSearchParams(window.location.search);
    if (next === usual) query.delete(name);
    else query.set(name, next);
    const text = query.toString();
    window.history.replaceState(null, "", text ? `${pathname}?${text}` : pathname);
  };
  return [value, change] as const;
}

/** The open tab of a work desk: the one in the address, or else the first that has work once the counts are in. */
export function useWorkTab(options: readonly string[], counts: (number | undefined)[]) {
  const [asked, change] = useParam("tab");
  const [start, setStart] = useState<string>();
  if (start === undefined) {
    const at = counts.findIndex((n) => n !== 0);
    if (at < 0) setStart(options[0]);
    else if (counts[at] !== undefined) setStart(options[at]);
  }
  return [options.includes(asked) ? asked : start ?? options[0], change] as const;
}

export interface Source<T> {
  data: T[] | undefined;
  error?: string;
  reload: () => void;
}

interface ListProps<T> {
  title: string;
  note?: React.ReactNode;
  tools?: React.ReactNode;
  of: Source<T>;
  keyOf: (row: T) => string;
  /** Text a row can be found by. */
  search: (row: T) => (string | null | undefined)[];
  hint: string;
  empty: { title: string; text: string };
  children: (row: T) => React.ReactNode;
}

/** A panel with one kind of work: search, rows, and the three states every list needs. */
export function WorkList<T>({ title, note, tools, of, keyOf, search, hint, empty, children }: ListProps<T>) {
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(STEP);
  const words = useDeferredValue(q).toLowerCase().split(/\s+/).filter(Boolean);
  const { data, error, reload } = of;
  const found = words.length ? data?.filter((row) => { const text = search(row).filter(Boolean).join(" ").toLowerCase(); return words.every((w) => text.includes(w)); }) : data;
  const rest = (found?.length ?? 0) - shown;

  return (
    <section className="panel" aria-label={title}>
      <div className="panel-head">
        <div className="min-w-0">
          <h2 className="panel-title">{title}</h2>
          {note && <p className="panel-note">{note}</p>}
        </div>
        {tools}
        {(data?.length ?? 0) >= SEARCH_FROM && (
          <label className="panel-search">
            <Search aria-hidden="true" />
            <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setShown(STEP); }} placeholder={hint} aria-label={`${hint} in ${title}`} autoComplete="off" spellCheck={false} />
          </label>
        )}
      </div>
      {error && data && <p className="note m-3" data-tone="warning" role="alert"><span>This list may not be up to date. {error} <button type="button" className="link" onClick={reload}>Reload</button></span></p>}
      {!data && error && <ErrorState text={error} onRetry={reload} />}
      {!data && !error && <TableSkeleton rows={6} cols={4} />}
      {data?.length === 0 && <EmptyState title={empty.title} text={empty.text} />}
      {!!data?.length && !found?.length && (
        <EmptyState title="No matches" text={`No rows contain "${q.trim()}". Try a shorter word.`}>
          <Button variant="outline" onClick={() => setQ("")}>Show all</Button>
        </EmptyState>
      )}
      {!!found?.length && <ul className="tasks">{found.slice(0, shown).map((row) => <li key={keyOf(row)} className="task">{children(row)}</li>)}</ul>}
      {rest > 0 && <div className="panel-foot"><Button variant="ghost" onClick={() => setShown(shown + STEP)}>Show {Math.min(rest, STEP)} more of {rest}</Button></div>}
    </section>
  );
}

/** Amount and its caption, lined up in one column over all rows. */
export function Fact({ value, note, tone }: { value: React.ReactNode; note?: React.ReactNode; tone?: "danger" }) {
  return (
    <div className="task-fact">
      <span className="task-value">{value}</span>
      {note && <span className="task-note" data-tone={tone}>{note}</span>}
    </div>
  );
}

const FIRST = 3;

interface Good {
  description: string;
  quantity: number;
  unit?: string | null;
  code?: string | null;
  note?: string;
}

/** The goods on a document, cut to the first few until asked for. */
export function GoodsList({ items }: { items: Good[] }) {
  const [all, setAll] = useState(false);
  const cut = !all && items.length > FIRST + 1;
  return (
    <>
      <ul className="task-items">
        {(cut ? items.slice(0, FIRST) : items).map((item, i) => (
          <li key={i}>
            <span>{item.code && <span className="code">{item.code}</span>}{item.description}</span>
            <span>{jumlah(item.quantity)} {item.unit}{item.note && <span className="text-ink-2"> {item.note}</span>}</span>
          </li>
        ))}
      </ul>
      {cut && <button type="button" className="link task-more" onClick={() => setAll(true)}>Show {items.length - FIRST} more items</button>}
    </>
  );
}

/** Button for a request; it stays off until the first press has finished. */
export function ActButton({ act, disabled, ...props }: ButtonProps & { act: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const press = async () => {
    setBusy(true);
    try { await act(); } finally { setBusy(false); }
  };
  return <Button type="button" size="sm" variant="soft" {...props} disabled={busy || disabled} aria-busy={busy} onClick={() => void press()} />;
}

/** Joins the parts of a sentence that exist. */
export const joined = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(", ");
