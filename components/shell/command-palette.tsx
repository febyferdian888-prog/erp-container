"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CornerDownLeft, FileText, Plus, Search, X } from "lucide-react";
import { AppTile } from "@/components/shell/app-tile";
import { Spinner } from "@/components/ui/spinner";
import { Badge } from "@/components/ui/status-badge";
import { linksOf, mayCreate, type AppEntry } from "@/lib/navigation";
import type { Permissions } from "@/lib/rbac-shared";
import type { SearchHit } from "@/lib/search";
import { mayLeave } from "@/lib/unsaved";

interface Row {
  key: string;
  section: "Documents" | "Create new" | "Open page";
  label: string;
  sub?: string;
  href: string;
  icon: React.ReactNode;
  status?: SearchHit["status"];
}

const has = (text: string, words: string[]) => {
  const t = text.toLowerCase();
  return words.every((w) => t.includes(w));
};

export function CommandPalette({ open, onClose, apps, current, perms }: { open: boolean; onClose: () => void; apps: AppEntry[]; current: AppEntry | null; perms: Permissions | null }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; hits: SearchHit[]; failed: boolean }>({ query: "", hits: [], failed: false });
  const [at, setAt] = useState(0);

  const q = query.trim();
  const busy = q.length >= 2 && found.query !== q;

  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  useEffect(() => {
    if (q.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("search"))))
        .then((hits: SearchHit[]) => setFound({ query: q, hits, failed: false }))
        .catch((e: Error) => { if (e.name !== "AbortError") setFound({ query: q, hits: [], failed: true }); });
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [q]);

  const rows = useMemo<Row[]>(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const scope = words.length || !current ? apps : [current];
    const out: Row[] = [];
    if (words.length) {
      for (const h of found.hits) out.push({ key: `${h.kind}${h.id}`, section: "Documents", label: h.label, sub: h.sub, href: h.href, status: h.status, icon: <FileText size={17} className="text-ink-3" aria-hidden="true" /> });
    }
    const seen = new Set<string>();
    for (const app of scope) {
      for (const link of linksOf(app)) {
        if (!link.create || !mayCreate(link, perms) || seen.has(link.create.href)) continue;
        if (words.length && !has(`${link.create.label} create buat ${link.find ?? ""}`, words)) continue;
        seen.add(link.create.href);
        out.push({ key: link.create.href, section: "Create new", label: link.create.label, href: link.create.href, icon: <Plus size={17} className="text-ink-3" aria-hidden="true" /> });
      }
    }
    for (const app of scope) {
      for (const link of linksOf(app)) {
        if (seen.has(link.href)) continue;
        if (words.length && !has(`${link.label} ${app.label} ${link.find ?? ""}`, words)) continue;
        seen.add(link.href);
        out.push({ key: link.href, section: "Open page", label: link.label, sub: app.label === link.label ? undefined : app.label, href: link.href, icon: <AppTile app={app} size={24} /> });
      }
    }
    return out;
  }, [q, found, apps, current, perms]);

  const index = Math.min(at, Math.max(0, rows.length - 1));

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const close = () => { setQuery(""); setAt(0); onClose(); };
  const go = async (row: Row | undefined) => {
    if (!row) return;
    close();
    if (await mayLeave()) router.push(row.href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setAt(Math.min(index + 1, rows.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAt(Math.max(index - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); go(rows[index]); }
  };

  return (
    <dialog ref={dialog} className="palette" aria-label="Search menus or documents" onCancel={(e) => { e.preventDefault(); close(); }} onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="palette-input">
        {busy ? <Spinner size={18} className="text-ink-3" /> : <Search size={18} className="text-ink-3" aria-hidden="true" />}
        <input
          value={query}
          onChange={(e) => { setQuery(e.target.value); setAt(0); }}
          onKeyDown={onKeyDown}
          placeholder="Document number, customer, vendor, part, or menu"
          aria-label="Keywords"
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={rows[index] ? `palette-${index}` : undefined}
          autoComplete="off"
          spellCheck={false}
        />
        <button type="button" className="nav-btn" aria-label="Close search" onClick={close}><X size={18} aria-hidden="true" /></button>
      </div>
      <div ref={list} id="palette-list" className="palette-list" role="listbox" aria-label="Search results">
        {rows.map((row, i) => (
          <div key={row.key} role="presentation">
            {row.section !== rows[i - 1]?.section && <p className="menu-label" role="presentation">{row.section}</p>}
            <button type="button" id={`palette-${i}`} role="option" aria-selected={i === index} tabIndex={-1} className="palette-item" onPointerMove={() => { if (i !== index) setAt(i); }} onClick={() => go(row)}>
              {row.icon}
              <span className="flex-1 truncate"><span className="font-medium">{row.label}</span>{row.sub && <span className="ml-2 text-[13px] text-ink-2">{row.sub}</span>}</span>
              {row.status && <Badge tone={row.status.tone}>{row.status.label}</Badge>}
              {i === index && <CornerDownLeft size={14} className="text-ink-3 max-md:hidden" aria-hidden="true" />}
            </button>
          </div>
        ))}
        {!busy && q.length >= 2 && found.failed && <p className="px-3 py-3 text-[13px] text-danger">The document search failed. Check your connection, then type again.</p>}
        {!busy && rows.length === 0 && !found.failed && <p className="px-3 py-6 text-center text-[13.5px] text-ink-2">Nothing matches &ldquo;{q}&rdquo;. Try only part of the document number or name.</p>}
      </div>
    </dialog>
  );
}
