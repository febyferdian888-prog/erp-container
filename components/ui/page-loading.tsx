"use client";

import { usePathname } from "next/navigation";
import { SheetSkeleton, Skeleton, TableSkeleton } from "@/components/ui/skeleton";
import { APPS, linksOf } from "@/lib/navigation";

const PLAIN = new Set(["/", ...APPS.map((app) => app.href), "/approvals"]);
const MENU = new Set(APPS.flatMap((app) => linksOf(app).map((link) => link.href)));

/** Shown the moment a link is clicked, in the shape of the page being opened. */
export function PageLoading() {
  const pathname = usePathname();
  if (PLAIN.has(pathname) || pathname.startsWith("/settings") || pathname.startsWith("/reports")) {
    return (
      <div className="page" role="status" aria-label="Loading page">
        <Skeleton className="mb-6 h-7 w-52" />
        <div className="counts">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-21" />)}</div>
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }
  if (!MENU.has(pathname)) return <SheetSkeleton />;
  return <ListSkeleton />;
}

export function ListSkeleton() {
  return (
    <div className="dv">
      <div className="cp">
        <div className="cp-left"><Skeleton className="h-9 w-28" /><Skeleton className="h-4 w-28" /></div>
        <div className="cp-mid"><Skeleton className="h-9 w-full" /></div>
        <div className="cp-right"><Skeleton className="h-8 w-28" /></div>
      </div>
      <TableSkeleton rows={14} />
    </div>
  );
}
