import { cn } from "@/lib/utils";

/** Holds the place of content that is still loading, in the same shape. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} aria-hidden="true" />;
}

const WIDTHS = ["w-24", "w-56", "w-32", "w-28", "w-20"];

export function TableSkeleton({ rows = 8, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div role="status" aria-label="Loading data">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex h-10 items-center justify-between gap-6 border-b border-line px-5">
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton key={c} className={cn("h-3.5 max-w-full", WIDTHS[(c + (r % 2 ? 2 : 0)) % WIDTHS.length], c > 2 && "max-md:hidden")} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function SheetSkeleton() {
  return (
    <div className="rc" role="status" aria-label="Loading document">
      <div className="rcp"><Skeleton className="h-8 w-24" /><Skeleton className="h-4 w-48" /></div>
      <div className="rc-body">
        <div className="sheet">
          <div className="sheet-head"><Skeleton className="h-8 w-64 max-w-full" /></div>
          <div className="sheet-sec fields">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="flex h-10 items-center gap-6"><Skeleton className="h-3.5 w-24" /><Skeleton className="h-3.5 flex-1" /></div>
            ))}
          </div>
          <div className="sheet-sec"><Skeleton className="h-36 w-full" /></div>
        </div>
      </div>
    </div>
  );
}
