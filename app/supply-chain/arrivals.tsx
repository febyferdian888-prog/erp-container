"use client";

import { useState } from "react";
import Link from "next/link";
import { NumberInput } from "@/components/ui/number-input";
import { ActButton, Fact, WorkList, type Source } from "@/components/work";
import { counted, daysPast, dueText, jumlah, tanggal } from "@/lib/format";
import { send } from "@/lib/records";
import { toast } from "@/lib/toast";

export interface Arrival {
  poId: string;
  poNumber: string;
  supplierName: string;
  deliveryDate: string | null;
  progress: number;
  draftGr: { id: string; receiptNumber: string } | null;
  lines: { id: string; description: string; unit: string | null; ordered: number; received: number }[];
}

export function Arrivals({ of, mayEdit }: { of: Source<Arrival>; mayEdit: boolean }) {
  return (
    <WorkList
      title="Goods not yet arrived"
      note={mayEdit ? "Tick the goods that have arrived and adjust the quantities. Stock goes up right away. If something is damaged or wrong, open its draft receipt and enter the rejected quantity." : undefined}
      of={of}
      keyOf={(o) => o.poId}
      search={(o) => [o.poNumber, o.supplierName, o.draftGr?.receiptNumber, ...o.lines.map((l) => l.description)]}
      hint="Search PO, vendor, or item"
      empty={{ title: "No goods are expected", text: "Purchase Orders appear here once sent to the vendor, until all their goods are received." }}
    >
      {(o) => <ArrivalRow order={o} mayEdit={mayEdit} />}
    </WorkList>
  );
}

function ArrivalRow({ order: o, mayEdit }: { order: Arrival; mayEdit: boolean }) {
  const [came, setCame] = useState<Record<string, number>>({});
  const items = o.lines.filter((l) => l.id in came).map((l) => ({ poItemId: l.id, quantity: came[l.id] }));
  const full = Object.fromEntries(o.lines.map((l) => [l.id, l.ordered - l.received]));
  const all = items.length === o.lines.length;

  const toggle = (id: string) => setCame(({ [id]: had, ...rest }) => (had === undefined ? { ...rest, [id]: full[id] } : rest));

  const save = async () => {
    try {
      const { receiptNumber } = await send<{ receiptNumber: string }>(`/api/purchase-orders/${o.poId}/receive`, "POST", { items });
      setCame({});
      toast.success(`${counted(items.length, "item")} received, recorded in ${receiptNumber}`);
    } catch (reason) {
      toast.error((reason as Error).message);
    }
  };

  return (
    <>
      <div className="min-w-0">
        <p className="task-title"><Link className="link" href={`/supply-chain/purchase-orders/${o.poId}`}>{o.poNumber}</Link> {o.supplierName}</p>
        <p className="task-meta">
          <span className="bar" aria-hidden="true"><span style={{ width: `${o.progress}%` }} /></span>
          <span>{o.progress}% received{o.draftGr && <>, draft receipt <Link className="link" href={`/supply-chain/goods-receipts/${o.draftGr.id}`}>{o.draftGr.receiptNumber}</Link></>}</span>
        </p>
      </div>
      <Fact value={o.deliveryDate ? tanggal(o.deliveryDate) : "No date"} note={o.deliveryDate ? dueText(o.deliveryDate) : "No arrival date set"} tone={o.deliveryDate && daysPast(o.deliveryDate) > 0 ? "danger" : undefined} />
      {mayEdit && <div className="task-side"><ActButton act={save} disabled={!items.length || items.some((i) => i.quantity <= 0)}>{items.length ? `Receive ${counted(items.length, "item")}` : "Record receipt"}</ActButton></div>}
      <div className="task-extra">
        <ul className="ticks">
          {mayEdit && o.lines.length > 1 && (
            <li className="tick"><label><input type="checkbox" className="check" checked={all} onChange={() => setCame(all ? {} : full)} /><span className="tick-name">Everything arrived in full</span></label></li>
          )}
          {o.lines.map((l) => (
            <li key={l.id} className="tick">
              <label>
                {mayEdit && <input type="checkbox" className="check" checked={l.id in came} onChange={() => toggle(l.id)} />}
                <span className="tick-name">{l.description}{l.received > 0 && <small>{jumlah(l.received)} of {jumlah(l.ordered)} {l.unit} already received</small>}</span>
              </label>
              <span className="tick-end">
                {l.id in came
                  ? <span className="inline-flex items-center gap-2"><NumberInput value={came[l.id]} max={full[l.id]} onValue={(n) => setCame({ ...came, [l.id]: n })} aria-label={`Quantity received, ${l.description}`} />{l.unit}</span>
                  : <>{jumlah(full[l.id])} {l.unit}</>}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
