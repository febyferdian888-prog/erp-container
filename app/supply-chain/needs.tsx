"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/status-badge";
import { ActButton, Fact, WorkList, type Source } from "@/components/work";
import { ask } from "@/lib/dialog";
import { counted, daysPast, dueText, jumlah, tanggal } from "@/lib/format";
import { change, expireRecords, request } from "@/lib/records";
import { toast } from "@/lib/toast";

/** One line of a sales order that nobody has bought yet. */
export interface Need {
  soItemId: string;
  soId: string;
  soNumber: string;
  customerPoNumber: string;
  customerName: string;
  deliveryDate: string | null;
  partNumber: string | null;
  description: string;
  quantity: number;
  unit: string | null;
  itemNotes: string | null;
  /** Asked for by Warehouse after the stock check. */
  requested: boolean;
  /** The customer has the invoice already, so these goods are the ones to buy first. */
  invoiced: boolean;
  inquiry: { id: string; number: string } | null;
}

/** Purchase orders a sales order already has. */
export interface Bought {
  id: string;
  existingPos: { poId: string; poNumber: string; supplierName: string }[];
}

interface Order {
  id: string;
  soNumber: string;
  customerPoNumber: string;
  customerName: string;
  deliveryDate: string | null;
  lines: Need[];
}

const newOrder = (lines: Need[]) => {
  const orders = [...new Set(lines.map((l) => l.soId))];
  return `/supply-chain/purchase-orders/new?${orders.length > 1 ? "soIds" : "soId"}=${orders.join(",")}&itemIds=${lines.map((l) => l.soItemId).join(",")}`;
};

export function Needs({ of, bought, mayEdit }: { of: Source<Need>; bought: Bought[]; mayEdit: boolean }) {
  const router = useRouter();
  const [ticked, setTicked] = useState<string[]>([]);

  const orders = useMemo(() => {
    if (!of.data) return undefined;
    const map = new Map<string, Order>();
    for (const line of of.data) {
      const order = map.get(line.soId) ?? { id: line.soId, soNumber: line.soNumber, customerPoNumber: line.customerPoNumber, customerName: line.customerName, deliveryDate: line.deliveryDate, lines: [] };
      order.lines.push(line);
      map.set(line.soId, order);
    }
    return [...map.values()];
  }, [of.data]);

  const chosen = of.data?.filter((l) => ticked.includes(l.soItemId)) ?? [];
  const toggle = (ids: string[]) => setTicked((now) => (ids.every((id) => now.includes(id)) ? now.filter((id) => !ids.includes(id)) : [...new Set([...now, ...ids])]));

  const askPrices = async () => {
    try {
      const made = await request<{ id: string; number: string; skippedCount: number }>("/api/price-inquiries/from-items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ soItemIds: chosen.map((l) => l.soItemId) }),
      });
      expireRecords();
      toast.success(made.skippedCount ? `${made.number} created. ${counted(made.skippedCount, "item")} skipped because already ordered or already in a price inquiry.` : `${made.number} created`);
      router.push(`/supply-chain/price-inquiries/${made.id}`);
    } catch (reason) {
      toast.error((reason as Error).message);
    }
  };

  const skip = async (order: Order) => {
    const yes = await ask({
      title: `Nothing to buy for ${order.soNumber}?`,
      text: `The remaining ${counted(order.lines.length, "item")} will be treated as supplied from stock, and this order leaves the list.`,
      confirm: "No purchase needed",
    });
    if (yes && await change(`/api/sales-orders/${order.id}/skip-procurement`, "POST", undefined, `${order.soNumber} marked as supplied from stock`)) {
      setTicked((now) => now.filter((id) => !order.lines.some((l) => l.soItemId === id)));
    }
  };

  return (
    <div>
      <WorkList
        title="Ordered items still to buy"
        note={mayEdit ? "Tick items to ask several vendors for prices, or to buy them on one PO." : undefined}
        of={{ ...of, data: orders }}
        keyOf={(o) => o.id}
        search={(o) => [o.soNumber, o.customerName, o.customerPoNumber, ...o.lines.flatMap((l) => [l.partNumber, l.description])]}
        hint="Search SO, customer, or item"
        empty={{ title: "All orders have been purchased", text: "Items Warehouse requests for a Sales Order, and orders invoiced before the goods were bought, appear here until they are on a Purchase Order." }}
      >
        {(o) => {
          const pos = bought.find((b) => b.id === o.id)?.existingPos ?? [];
          const free = o.lines.filter((l) => !l.inquiry).map((l) => l.soItemId);
          const some = o.lines.some((l) => ticked.includes(l.soItemId));
          return (
            <>
              <div className="min-w-0">
                <p className="task-title"><Link className="link" href={`/supply-chain/sales-orders/${o.id}`}>{o.soNumber}</Link> {o.customerName}{o.lines[0].invoiced && <> <Badge tone="warning">Invoiced, not bought yet</Badge></>}</p>
                <p className="task-meta">
                  <span>
                    Customer PO {o.customerPoNumber}
                    {pos.length > 0 && <>, partly on {pos.map((p, i) => <span key={p.poId}>{i > 0 && ", "}<Link className="link" href={`/supply-chain/purchase-orders/${p.poId}`}>{p.poNumber}</Link> ({p.supplierName})</span>)}</>}
                  </span>
                </p>
              </div>
              <Fact value={o.deliveryDate ? tanggal(o.deliveryDate) : "No date"} note={o.deliveryDate ? `Deliver: ${dueText(o.deliveryDate).toLowerCase()}` : "No delivery date set"} tone={o.deliveryDate && daysPast(o.deliveryDate) > 0 ? "danger" : undefined} />
              {mayEdit && !some && (
                <div className="task-side">
                  {!o.lines[0].requested && <ActButton variant="outline" act={() => skip(o)}>No purchase needed</ActButton>}
                  <Button asChild size="sm" variant="soft"><Link href={newOrder(o.lines)}>Create PO</Link></Button>
                </div>
              )}
              <div className="task-extra">
                <ul className="ticks">
                  {mayEdit && free.length > 1 && (
                    <li className="tick">
                      <label><input type="checkbox" className="check" checked={free.every((id) => ticked.includes(id))} onChange={() => toggle(free)} /><span className="tick-name">Select all items {o.soNumber}</span></label>
                    </li>
                  )}
                  {o.lines.map((l) => (
                    <li key={l.soItemId} className="tick">
                      <label>
                        {mayEdit && <input type="checkbox" className="check" checked={ticked.includes(l.soItemId)} disabled={!!l.inquiry} onChange={() => toggle([l.soItemId])} />}
                        <span className="tick-name">{l.partNumber && <span className="code">{l.partNumber}</span>}{l.description}{l.itemNotes && <small>{l.itemNotes}</small>}</span>
                      </label>
                      {l.inquiry && <Link className="link text-[13px]" href={`/supply-chain/price-inquiries/${l.inquiry.id}`}>Awaiting prices {l.inquiry.number}</Link>}
                      <span className="tick-end">{jumlah(l.quantity)} {l.unit}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          );
        }}
      </WorkList>
      {chosen.length > 0 && (
        <div className="chosen" role="region" aria-label="Selected items">
          <span>{counted(chosen.length, "item")} from {counted(new Set(chosen.map((l) => l.soId)).size, "Sales Order")}</span>
          <Button type="button" variant="ghost" onClick={() => setTicked([])}>Clear</Button>
          <ActButton size="default" variant="outline" act={askPrices}>Ask vendors for prices</ActButton>
          <Button asChild><Link href={newOrder(chosen)}>Create Purchase Order</Link></Button>
        </div>
      )}
    </div>
  );
}
