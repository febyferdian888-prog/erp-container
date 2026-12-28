"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

export interface View {
  q: string;
  on: string[];
  group: string;
  sort: string;
  board: boolean;
  page: number;
}

type Alias = ((params: URLSearchParams) => string[]) | undefined;

function read(params: URLSearchParams, alias: Alias, boardFirst: boolean): View {
  const on = (params.get("f") ?? "").split(",").filter(Boolean);
  return {
    q: params.get("q") ?? "",
    on: on.length ? on : alias?.(params) ?? [],
    group: params.get("g") ?? "",
    sort: params.get("s") ?? "",
    board: params.has("v") ? params.get("v") === "papan" : boardFirst,
    page: Math.max(1, Number(params.get("p")) || 1),
  };
}

function write(view: View, boardFirst: boolean) {
  const params = new URLSearchParams();
  if (view.q.trim()) params.set("q", view.q.trim());
  if (view.on.length) params.set("f", view.on.join(","));
  if (view.group) params.set("g", view.group);
  if (view.sort) params.set("s", view.sort);
  if (view.board !== boardFirst) params.set("v", view.board ? "papan" : "daftar");
  if (view.page > 1) params.set("p", String(view.page));
  return params.toString();
}

/** Search, filters, grouping, and sorting live in the address bar, so a view can be shared and survives going back. */
export function useView(alias: Alias, boardFirst: boolean) {
  const params = useSearchParams();
  const pathname = usePathname();
  const [view, setView] = useState(() => read(params, alias, boardFirst));
  const written = useRef(params.toString());

  useEffect(() => {
    const now = params.toString();
    if (now === written.current) return;
    written.current = now;
    setView(read(params, alias, boardFirst));
  }, [params, alias, boardFirst]);

  useEffect(() => {
    const next = write(view, boardFirst);
    if (next === written.current) return;
    const timer = setTimeout(() => {
      written.current = next;
      window.history.replaceState(null, "", next ? `${pathname}?${next}` : pathname);
    }, 150);
    return () => clearTimeout(timer);
  }, [view, pathname, boardFirst]);

  const patch = useCallback((change: Partial<View>) => setView((now) => ({ ...now, page: 1, ...change })), []);

  const toggle = useCallback((key: string) => setView((now) => ({
    ...now,
    page: 1,
    on: now.on.includes(key) ? now.on.filter((k) => k !== key) : [...now.on, key],
  })), []);

  return { view, patch, toggle };
}
