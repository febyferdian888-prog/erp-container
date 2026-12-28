"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowUpRight, Plus } from "lucide-react";
import { renewChoices } from "@/lib/records";
import { cn } from "@/lib/utils";

export interface Choice {
  value: string;
  label: string;
  /** Shown next to the label: a code, a unit, a date. Also searched. */
  note?: string;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  /** Undefined while the choices are still loading. */
  choices: Choice[] | undefined;
  /** Label for a value that is not among the choices, such as a deleted customer. */
  known?: string;
  /** Why the choices could not be loaded. */
  error?: string;
  onRetry?: () => void;
  placeholder?: string;
  /** Page of the chosen record. */
  href?: (value: string) => string;
  create?: { label: string; href: (typed: string) => string };
  /** Keeps text that matches no choice as the value itself. */
  free?: boolean;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
}

const SHOWN = 40;
const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

function search(choices: Choice[], query: string) {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return choices;
  const first = words[0];
  const hits = choices.filter((c) => {
    const text = plain(`${c.label} ${c.note ?? ""}`);
    return words.every((w) => text.includes(w));
  });
  return hits.sort((a, b) => Number(plain(b.label).startsWith(first)) - Number(plain(a.label).startsWith(first)));
}

/** Text box that finds one record by any part of its name or code. */
export function Picker({ value, onChange, choices, known, error, onRetry, placeholder = "Choose", href, create, free, required, disabled, id, className, ...aria }: Props) {
  const list = useId();
  const box = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [active, setActive] = useState(0);

  const chosen = useMemo(() => choices?.find((c) => c.value === value), [choices, value]);
  const label = chosen?.label ?? (free ? value : value ? known ?? (choices ? "" : "Loading…") : "");
  const missing = !choices && !error;
  const hits = useMemo(() => search(choices ?? [], text ?? ""), [choices, text]);
  const shown = hits.slice(0, SHOWN);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const from = box.current?.getBoundingClientRect();
      const to = panel.current;
      if (!from || !to) return;
      const view = window.visualViewport;
      const bottom = view ? view.height + view.offsetTop : window.innerHeight;
      const width = Math.min(Math.max(from.width, 300), window.innerWidth - 16);
      const below = bottom - from.bottom - 12;
      const above = from.top - 12;
      const up = below < 200 && above > below;
      to.style.width = `${width}px`;
      to.style.left = `${Math.max(8, Math.min(from.left, window.innerWidth - width - 8))}px`;
      to.style.maxHeight = `${Math.min(320, Math.max(120, up ? above : below))}px`;
      to.style.top = up ? "auto" : `${from.bottom + 4}px`;
      to.style.bottom = up ? `${window.innerHeight - from.top + 4}px` : "auto";
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    window.visualViewport?.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("resize", place);
    };
  }, [open, shown.length]);

  useEffect(() => {
    if (open) document.getElementById(`${list}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, list]);

  const close = () => { setOpen(false); setText(null); setActive(0); };
  const choose = (choice: Choice) => { onChange(choice.value); close(); };

  const leave = () => {
    if (text !== null) {
      const said = text.trim();
      const same = (choices ?? []).find((c) => plain(c.label) === plain(said));
      if (!said) onChange("");
      else if (same) onChange(same.value);
      else if (free) onChange(said);
    }
    close();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) setOpen(true);
      else setActive((i) => Math.max(0, Math.min(shown.length - 1, i + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      if (free && !text?.trim()) close();
      else if (shown[active]) choose(shown[active]);
      else leave();
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };

  return (
    <span className={cn("picker", className)}>
      <input
        ref={box}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={open && shown.length ? `${list}-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        className="control"
        placeholder={missing && !free ? "Loading choices…" : placeholder}
        required={required}
        disabled={disabled}
        value={text ?? label}
        onChange={(e) => { setText(e.target.value); setOpen(true); setActive(0); }}
        onClick={() => setOpen(true)}
        onFocus={(e) => e.target.select()}
        onBlur={leave}
        onKeyDown={onKeyDown}
        {...aria}
      />
      {href && value && label && (
        <Link href={href(value)} prefetch={false} className="picker-go" aria-label={`Open ${label}`} title={`Open ${label}`}><ArrowUpRight aria-hidden="true" /></Link>
      )}
      {open && createPortal(
        <div ref={panel} className="menu picker-panel" onMouseDown={(e) => e.preventDefault()}>
          <div id={list} role="listbox" aria-label={aria["aria-label"] ?? placeholder}>
            {shown.map((c, i) => (
              <div key={c.value} id={`${list}-${i}`} role="option" aria-selected={i === active} data-current={c.value === value ? "" : undefined} className="menu-item picker-item" onMouseMove={() => { if (i !== active) setActive(i); }} onClick={() => choose(c)}>
                <span className="picker-label">{c.label}</span>
                {c.note && <span className="picker-note">{c.note}</span>}
              </div>
            ))}
          </div>
          {missing && <p className="picker-hint">Loading choices…</p>}
          {!choices && error && <p className="picker-hint">The choices could not be loaded. {onRetry && <button type="button" className="btn btn-link" onClick={onRetry}>Try again</button>}</p>}
          {choices && !hits.length && <p className="picker-hint">{text?.trim() ? `Nothing matches "${text.trim()}".` : "No choices yet."}</p>}
          {hits.length > SHOWN && <p className="picker-hint">{hits.length - SHOWN} more. Type a name or code to narrow it down.</p>}
          {create && (
            <>
              <div className="menu-line" />
              <Link href={create.href(text?.trim() ?? "")} target="_blank" className="menu-item" onClick={() => window.addEventListener("focus", renewChoices, { once: true })}><Plus aria-hidden="true" />{create.label}</Link>
            </>
          )}
        </div>,
        document.body,
      )}
    </span>
  );
}
