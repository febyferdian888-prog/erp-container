"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { hasUnsaved, mayLeave } from "@/lib/unsaved";

/** Asks before a link, a reload, or a closed tab throws away typed work. */
export function LeaveGuard() {
  const router = useRouter();

  useEffect(() => {
    const onClick = async (e: MouseEvent) => {
      if (!hasUnsaved() || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.target === "_blank" || link.hasAttribute("download") || link.origin !== window.location.origin) return;
      if (link.pathname === window.location.pathname && link.hash) return;
      e.preventDefault();
      e.stopPropagation();
      if (!(await mayLeave())) return;
      if (link.isConnected) link.click();
      else router.push(link.pathname + link.search + link.hash);
    };
    const onUnload = (e: BeforeUnloadEvent) => { if (hasUnsaved()) e.preventDefault(); };
    window.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [router]);

  return null;
}
