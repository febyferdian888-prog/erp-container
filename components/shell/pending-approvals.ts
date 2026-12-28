"use client";

import { useEffect, useState } from "react";

const FRESH_MS = 120_000;
const CHANGED = "erp:approvals-changed";

let count = 0;
let readAt = 0;

/** Call after a request is approved, rejected, or submitted. */
export function approvalsChanged() {
  readAt = 0;
  window.dispatchEvent(new Event(CHANGED));
}

/** Number of documents this user can decide on now; re-read at most every two minutes while moving between pages. */
export function usePendingApprovals(pathname: string) {
  const [value, setValue] = useState(count);

  useEffect(() => {
    let alive = true;
    const read = () => {
      if (Date.now() - readAt < FRESH_MS) return;
      readAt = Date.now();
      fetch("/api/approvals?status=pending")
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { approvals: { canDecide: boolean }[] } | null) => {
          if (!data) return;
          count = data.approvals.filter((a) => a.canDecide).length;
          if (alive) setValue(count);
        })
        .catch(() => { readAt = 0; });
    };
    // After the page's own requests, so the badge never delays the content.
    const timer = setTimeout(read, 1200);
    window.addEventListener(CHANGED, read);
    return () => { alive = false; clearTimeout(timer); window.removeEventListener(CHANGED, read); };
  }, [pathname]);

  return value;
}
