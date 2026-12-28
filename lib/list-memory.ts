"use client";

const KEEP = "erp:trail";
const positions = new Map<string, number>();

/** Which list the user came from and the order of its rows, for the breadcrumb and the previous/next buttons. */
export interface Trail {
  path: string;
  url: string;
  hrefs: string[];
}

export function leaveTrail(trail: Trail) {
  try {
    sessionStorage.setItem(KEEP, JSON.stringify(trail));
  } catch {
    // Storage full or blocked: the record still opens, only without previous/next.
  }
}

export function readTrail(): Trail | null {
  try {
    const kept = sessionStorage.getItem(KEEP);
    return kept ? (JSON.parse(kept) as Trail) : null;
  } catch {
    return null;
  }
}

export const keepScroll = (path: string, top: number) => { positions.set(path, top); };
export const lastScroll = (path: string) => positions.get(path) ?? 0;
