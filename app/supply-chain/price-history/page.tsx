"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { TableSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { WorkPage } from "@/components/work";
import { jumlah, rupiah, tanggal } from "@/lib/format";
import { useLast, useRecords } from "@/lib/records";

interface Vendor { supplierId: string; supplierName: string; last: number; lastDate: string; lastRef: string; min: number; max: number; avg: number; count: number }
interface Item { key: string; partNumber: string; description: string; vendors: Vendor[] }

const SHORTEST = 2;
const PAUSE_MS = 300;

export default function PriceHistoryPage() {
  const asked = useSearchParams().get("q") ?? "";
  const pathname = usePathname();
  const [typed, setTyped] = useState(asked);
  const [q, setQ] = useState(asked.trim());
  const ready = q.length >= SHORTEST;
  const { data, error, reload } = useRecords<{ groups: Item[] }>(ready ? `/api/price-history?q=${encodeURIComponent(q)}` : null);
  const items = useLast(data)?.groups;

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = typed.trim();
      setQ(next);
      window.history.replaceState(null, "", next ? `${pathname}?q=${encodeURIComponent(next)}` : pathname);
    }, PAUSE_MS);
    return () => clearTimeout(timer);
  }, [typed, pathname]);

  return (
    <WorkPage title="Purchase price history" sub="Prices each vendor has given, taken from bills and Purchase Orders. All prices before PPN.">
      <label className="panel-search seek">
        <Search aria-hidden="true" />
        <input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type a part number or item name" aria-label="Search part number or item name" autoComplete="off" spellCheck={false} autoFocus />
      </label>

      <div className="mt-4" aria-live="polite" aria-busy={ready && !data && !error}>
        {!ready && <EmptyState title="Which item do you want to compare?" text="Type at least two letters of a part number or item name. The vendor with the lowest latest price is listed first." />}
        {ready && error && !data && <ErrorState text={error} onRetry={reload} />}
        {ready && !error && !items && <section className="panel"><TableSkeleton rows={5} cols={5} /></section>}
        {ready && data?.groups.length === 0 && <EmptyState title="Never purchased" text={`No bill or Purchase Order contains "${q}". Try part of the part number or one word of the item name.`} />}
        {ready && !error && items?.map((item) => <PricePanel key={item.key} item={item} />)}
      </div>
    </WorkPage>
  );
}

function PricePanel({ item }: { item: Item }) {
  return (
    <section className="panel" aria-label={item.description}>
      <div className="panel-head">
        <div className="min-w-0">
          <h2 className="panel-title">{item.description}</h2>
          <p className="panel-note">{item.partNumber || "No part number"}</p>
        </div>
      </div>
      <div className="lines-wrap flush">
        <table className="lines">
          <thead>
            <tr>
              <th scope="col">Vendor</th><th scope="col" className="num">Latest price</th><th scope="col">From document</th>
              <th scope="col" className="num">Lowest</th><th scope="col" className="num">Highest</th><th scope="col" className="num">Average</th><th scope="col" className="num">Times bought</th>
            </tr>
          </thead>
          <tbody>
            {item.vendors.map((v, i) => (
              <tr key={v.supplierId}>
                <td data-label="Vendor"><p className="cell strong">{v.supplierName}{i === 0 && item.vendors.length > 1 && <span className="badge ml-2" data-tone="success">Cheapest</span>}</p></td>
                <td data-label="Latest price" className="num"><p className="cell strong">{rupiah(v.last)}</p></td>
                <td data-label="From document"><p className="cell">{v.lastRef}, {tanggal(v.lastDate)}</p></td>
                <td data-label="Lowest" className="num"><p className="cell">{rupiah(v.min)}</p></td>
                <td data-label="Highest" className="num"><p className="cell">{rupiah(v.max)}</p></td>
                <td data-label="Average" className="num"><p className="cell">{rupiah(v.avg)}</p></td>
                <td data-label="Times bought" className="num"><p className="cell">{jumlah(v.count)}</p></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
