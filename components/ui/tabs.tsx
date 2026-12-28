"use client";

import { useEffect, useId, useRef } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { centreIn, cn } from "@/lib/utils";

export interface Tab {
  key: string;
  label: string;
  count?: number;
  /** Second line of a card: an amount, or what is late. */
  sub?: React.ReactNode;
}

interface Props {
  tabs: Tab[];
  value: string;
  onChange: (key: string) => void;
  label: string;
  /** Draws each tab as a card with its number large; for pages where the counts come first. */
  cards?: boolean;
  children: React.ReactNode;
}

/** Row of tabs over one panel; arrow keys move between them. */
export function Tabs({ tabs, value, onChange, label, cards, children }: Props) {
  const id = useId();
  const row = useRef<HTMLDivElement>(null);
  const at = tabs.findIndex((t) => t.key === value);

  // A link may open a tab that starts outside a phone's screen.
  useEffect(() => centreIn(row.current, row.current?.children[at]), [at]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const to = e.key === "ArrowRight" ? at + 1 : e.key === "ArrowLeft" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    const next = (to + tabs.length) % tabs.length;
    onChange(tabs[next].key);
    row.current?.querySelectorAll<HTMLElement>("[role=tab]")[next]?.focus();
  };

  return (
    <>
      <div ref={row} className={cards ? "counts" : "tabs"} role="tablist" aria-label={label} onKeyDown={onKeyDown}>
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" id={`${id}-${t.key}`} aria-selected={t.key === value} aria-controls={`${id}-panel`} tabIndex={t.key === value ? 0 : -1} className={cards ? "count" : "tab"} onClick={() => onChange(t.key)}>
            {cards ? (
              <>
                <span className="count-label">{t.label}</span>
                {t.count === undefined ? <Skeleton className="my-1 h-6 w-10" /> : <span className={cn("count-value", !t.count && "text-ink-3")}>{t.count}</span>}
                <span className="count-sub">{t.sub ?? "\u00a0"}</span>
              </>
            ) : (
              <>{t.label}{!!t.count && <span className="tab-count">{t.count}</span>}</>
            )}
          </button>
        ))}
      </div>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${value}`}>{children}</div>
    </>
  );
}
