"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Fact, WorkList, type Source } from "@/components/work";
import { counted, jumlah, rupiah } from "@/lib/format";
import { BillEntry } from "./purchase-orders/vendor-bills";

export interface Unbilled {
  poId: string;
  poNumber: string;
  supplierName: string;
  ppnPercent: number;
  poSubtotal: number;
  dpBilled: number;
  lines: { id: string; description: string; unit: string | null; quantity: number; remaining: number; unitPrice: number }[];
}

const cents = (n: number) => Math.round(n * 100) / 100;

export function Billing({ of, mayEdit }: { of: Source<Unbilled>; mayEdit: boolean }) {
  return (
    <WorkList
      title="Goods not billed by vendors yet"
      note={mayEdit ? "Tick the items on the vendor's invoice, then record the bill. Values before PPN." : "Values before PPN."}
      of={of}
      keyOf={(o) => o.poId}
      search={(o) => [o.poNumber, o.supplierName, ...o.lines.map((l) => l.description)]}
      hint="Search PO, vendor, or item"
      empty={{ title: "All goods have been billed", text: "Purchase Orders sent to vendors appear here until their bills are recorded." }}
    >
      {(o) => <BillingRow order={o} mayEdit={mayEdit} />}
    </WorkList>
  );
}

function BillingRow({ order: o, mayEdit }: { order: Unbilled; mayEdit: boolean }) {
  const [ticked, setTicked] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const ids = o.lines.map((l) => l.id);
  const chosen = ticked.filter((id) => ids.includes(id));
  const all = chosen.length === ids.length;
  const worth = cents(o.lines.filter((l) => chosen.includes(l.id)).reduce((s, l) => s + cents(l.remaining * l.unitPrice), 0));
  // The vendor's final invoice nets off the down payment in proportion to the goods on it.
  const down = o.poSubtotal > 0 ? cents(Math.min(o.dpBilled * (worth / o.poSubtotal), worth)) : 0;

  return (
    <>
      <div className="min-w-0">
        <p className="task-title"><Link className="link" href={`/supply-chain/purchase-orders/${o.poId}`}>{o.poNumber}</Link> {o.supplierName}</p>
        {o.dpBilled > 0 && <p className="task-meta">DP {rupiah(o.dpBilled)} already billed and deducted from this bill.</p>}
      </div>
      <Fact value={rupiah(o.lines.reduce((s, l) => s + l.remaining * l.unitPrice, 0))} note="Not billed yet" />
      {mayEdit && !open && <div className="task-side"><Button type="button" size="sm" variant="soft" disabled={!chosen.length} onClick={() => setOpen(true)}>{chosen.length ? `Record bill for ${counted(chosen.length, "item")}` : "Record bill"}</Button></div>}
      <div className="task-extra">
        <ul className="ticks">
          {mayEdit && ids.length > 1 && (
            <li className="tick"><label><input type="checkbox" className="check" disabled={open} checked={all} onChange={() => setTicked(all ? [] : ids)} /><span className="tick-name">All items on this PO</span></label></li>
          )}
          {o.lines.map((l) => (
            <li key={l.id} className="tick">
              <label>
                {mayEdit && <input type="checkbox" className="check" disabled={open} checked={chosen.includes(l.id)} onChange={() => setTicked(chosen.includes(l.id) ? chosen.filter((id) => id !== l.id) : [...chosen, l.id])} />}
                <span className="tick-name">{l.description}<small>{jumlah(l.remaining)} {l.unit} x {rupiah(l.unitPrice)}</small></span>
              </label>
              <span className="tick-end">{rupiah(l.remaining * l.unitPrice)}</span>
            </li>
          ))}
        </ul>
        {open && (
          <div className="mt-3">
            <p className="task-meta mb-2">{counted(chosen.length, "item")} worth {rupiah(worth)}{down > 0 && `, less DP ${rupiah(down)}, leaving ${rupiah(worth - down)}`}.</p>
            <BillEntry poId={o.poId} ppnPercent={o.ppnPercent} amount={cents(worth - down)} itemIds={chosen} onDone={() => { setOpen(false); setTicked([]); }} />
          </div>
        )}
      </div>
    </>
  );
}
