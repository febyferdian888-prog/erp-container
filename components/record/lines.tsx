"use client";

import { cloneElement, isValidElement, useEffect, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface LineColumn<L> {
  /** Needed when two columns can carry the same label. */
  key?: string;
  label: string;
  /** CSS width, for example "110px" or "22%". */
  width?: string;
  num?: boolean;
  /** On a phone this cell takes the whole width, without its label. */
  full?: boolean;
  /** Stays in view while a wide table scrolls sideways. */
  stick?: boolean;
  /** Lets a long heading, such as a vendor's name, run over several lines. */
  wrap?: boolean;
  cell: (line: L, put: (patch: Partial<L>) => void, index: number) => React.ReactNode;
}

interface Props<L> {
  lines: L[];
  onChange?: (lines: L[]) => void;
  columns: LineColumn<L>[];
  /** A new empty line; without it, lines cannot be added. */
  blank?: () => L;
  addLabel?: string;
  /** Fewest lines that must stay. */
  keep?: number;
  /** Lines that must stay whatever happens, because another document points at them. */
  fixed?: (line: L) => boolean;
  /** Runs on a line after one of its cells changed, to keep totals in step. */
  settle?: (line: L) => L;
  empty?: string;
  label: string;
}

// A column may give way a little on a small screen; past that the table scrolls instead of hiding what is in it.
const least = (width: string) => (width.endsWith("px") ? `${Math.round(parseInt(width, 10) * 0.8)}px` : undefined);

/** Editable rows of a document: goods, services, journal lines. */
export function Lines<L extends object>({ lines, onChange, columns, blank, addLabel = "Add line", keep = 1, fixed, settle, empty, label }: Props<L>) {
  const body = useRef<HTMLTableSectionElement>(null);
  const added = useRef(false);
  const removable = !!onChange && !!blank;
  // Rows keep their identity when one above them is removed.
  const [keys, setKeys] = useState(() => lines.map((_, i) => i));
  if (keys.length !== lines.length) {
    const top = Math.max(-1, ...keys);
    setKeys(lines.map((_, i) => keys[i] ?? top + 1 + i));
  }

  useEffect(() => {
    if (!added.current) return;
    added.current = false;
    body.current?.lastElementChild?.querySelector<HTMLElement>("input, select, textarea")?.focus();
  }, [lines.length]);

  const put = (index: number) => (patch: Partial<L>) =>
    onChange?.(lines.map((line, i) => {
      if (i !== index) return line;
      const next = { ...line, ...patch };
      return settle ? settle(next) : next;
    }));

  return (
    <>
      <div className="lines-wrap">
        <table className="lines" aria-label={label}>
          <thead>
            <tr>
              {columns.map((c) => <th key={c.key ?? c.label} scope="col" className={cn(c.num && "num", c.stick && "stick", c.wrap && "wrap") || undefined} style={c.width ? { width: c.width, minWidth: least(c.width) } : undefined}>{c.label}</th>)}
              {removable && <th scope="col" className="w-12"><span className="sr-only">Delete line</span></th>}
            </tr>
          </thead>
          <tbody ref={body}>
            {lines.map((line, i) => (
              <tr key={keys[i] ?? `new-${i}`}>
                {columns.map((c) => {
                  const content = c.cell(line, put(i), i);
                  const named = isValidElement<{ "aria-label"?: string }>(content) && typeof content.type !== "string" && !content.props["aria-label"]
                    ? cloneElement(content, { "aria-label": `${c.label}, line ${i + 1}` })
                    : content;
                  return <td key={c.key ?? c.label} data-label={c.label} className={cn(c.num && "num", c.full && "full", c.stick && "stick") || undefined}>{named}</td>;
                })}
                {removable && (
                  <td className="lines-del">
                    {lines.length > keep && !fixed?.(line) && (
                      <Button variant="ghost" size="icon" type="button" aria-label={`Delete line ${i + 1}`} title="Delete line" onClick={() => { setKeys(keys.filter((_, at) => at !== i)); onChange(lines.filter((_, at) => at !== i)); }}><Trash2 aria-hidden="true" /></Button>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {!lines.length && <tr><td colSpan={columns.length + 1} className="full"><p className="cell text-ink-2">{empty ?? "No lines yet."}</p></td></tr>}
          </tbody>
        </table>
      </div>
      {blank && onChange && (
        <div className="lines-add">
          <Button type="button" variant="soft" size="sm" onClick={() => { added.current = true; onChange([...lines, blank()]); }}><Plus aria-hidden="true" />{addLabel}</Button>
        </div>
      )}
    </>
  );
}
