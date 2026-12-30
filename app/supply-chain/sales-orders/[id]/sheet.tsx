"use client";

import Link from "next/link";
import { useCanEdit, useCanView } from "@/components/permissions";
import { Lines, Loaded, OrderSteps, RecordPage, Section, Value, type LineColumn } from "@/components/record";
import { FlowNotes, useFlow } from "@/components/record/flow";
import { StockCheck, useOrderStock } from "@/components/record/stock-check";
import { Button } from "@/components/ui/button";
import { Badge, StatusBadge } from "@/components/ui/status-badge";
import { counted, jumlah, tanggal } from "@/lib/format";
import { useRecords } from "@/lib/records";
import type { SoCoverage } from "@/lib/so-procurement";
import { reading } from "@/lib/use-record-form";

interface VendorOrder {
  id: string;
  poNumber: string;
  status: string;
}

interface Order {
  id: string;
  soNumber: string;
  poNumber: string;
  poDate: string;
  /** Null on orders from before the current process. */
  flow: number | null;
  deliveryDate: string | null;
  status: string;
  notes: string | null;
  customer: { name: string };
  progress: { key: string; label: string; service?: boolean };
  items: { id: string; partNumber: string | null; description: string; quantity: string; unit: string | null; notes: string | null }[];
  purchaseOrders: VendorOrder[];
  poSources: { purchaseOrder: VendorOrder & { deletedAt: string | null } }[];
}

type Item = Order["items"][number] & { cover?: SoCoverage["items"][number] };

const COLUMNS: LineColumn<Item>[] = [
  { label: "Part number", width: "170px", cell: (i) => <span className="cell block">{i.partNumber || "-"}</span> },
  { label: "Item name", full: true, cell: (i) => <div className="cell"><strong className="font-semibold">{i.description}</strong>{i.notes && <p className="text-ink-2">{i.notes}</p>}</div> },
  { label: "Quantity", width: "92px", num: true, cell: (i) => <span className="cell block">{jumlah(i.quantity)}</span> },
  { label: "Unit", width: "84px", cell: (i) => <span className="cell block">{i.unit}</span> },
  { label: "Purchasing", width: "300px", cell: ({ cover }) => <Bought cover={cover} /> },
];

function Bought({ cover }: { cover: Item["cover"] }) {
  if (!cover) return <span className="cell block">-</span>;
  return (
    <div className="cell">
      {cover.orders.map((o) => <p key={o.poId}><Link className="link" href={`/supply-chain/purchase-orders/${o.poId}`}>{o.poNumber}</Link>, {o.supplierName}{o.quantity !== null && `, ${jumlah(o.quantity)} ${cover.unit ?? ""}`}</p>)}
      {cover.outstandingQty > 0 && <Badge tone="warning">{cover.orders.length ? `${jumlah(cover.outstandingQty)} still not ordered` : "Not ordered from a vendor"}</Badge>}
    </div>
  );
}

/** What purchasing needs from a sales order: goods and vendor POs, without selling prices. */
export function OrderNeeds({ id }: { id: string }) {
  const order = useRecords<Order>(`/api/sales-orders/${id}`);
  const cover = useRecords<SoCoverage>(`/api/sales-orders/${id}/coverage`);
  return <Loaded of={[order, cover]}>{() => <Sheet order={order.data!} cover={cover.data!} />}</Loaded>;
}

function Sheet({ order, cover }: { order: Order; cover: SoCoverage }) {
  const seesSales = useCanView(["sales"]);
  const mayBuy = useCanEdit(["purchasing"]);
  const mayShip = useCanEdit(["warehouse"]);
  const active = order.flow !== null && !["draft", "cancelled"].includes(order.status);
  const stock = useOrderStock(active ? order.id : undefined);
  const flow = useFlow("SalesOrder", active ? order.id : undefined);
  const covered = new Map(cover.items.map((i) => [i.id, i]));
  const items = order.items.map((i): Item => ({ ...i, cover: covered.get(i.id) }));
  const vendorOrders = [...new Map([...order.purchaseOrders, ...order.poSources.map((s) => s.purchaseOrder).filter((p) => !p.deletedAt)].map((p) => [p.id, p])).values()];
  const open = cover.outstandingItems > 0 && order.status !== "cancelled";

  return (
    <RecordPage
      form={reading(order.id, "/supply-chain")}
      title={order.soNumber}
      kind="Items of the order"
      listLabel="Sales Orders"
      area={["purchasing", "warehouse"]}
      relatedType="SalesOrder"
      stages={<OrderSteps progress={order.progress} />}
      notices={active && <FlowNotes state={flow} ahead only={["order.goods", "order.payment"]} />}
      follow={(
        <>
          {mayShip && flow && !flow.later.some((l) => l.rule === "order.payment") && stock.data?.lines.some((l) => l.ready > l.drafted) && <Button asChild><Link href={`/sales/delivery/new?soId=${order.id}`}>Create delivery order</Link></Button>}
          {open && mayBuy && <Button asChild variant={mayShip ? "outline" : "default"}><Link href={`/supply-chain/purchase-orders/new?soId=${order.id}`}>Create vendor PO</Link></Button>}
        </>
      )}
    >
      <Section fields>
        <Value label="Customer">{order.customer.name}</Value>
        <Value label="Customer PO">{order.poNumber}, {tanggal(order.poDate)}</Value>
        <Value label="Requested arrival">{tanggal(order.deliveryDate) || "Not specified"}</Value>
        {seesSales && <Value label="Full order"><Link className="link" href={`/sales/orders/${order.id}`}>Open Sales Order</Link></Value>}
        {order.notes && <Value label="Note" wide><span className="whitespace-pre-line">{order.notes}</span></Value>}
      </Section>
      <Section title="Items" note={cover.outstandingItems > 0 ? `${cover.outstandingItems} of ${counted(items.length, "item")} still need to be ordered from a vendor.` : active ? "Nothing requested is waiting for a vendor PO." : "All items have been ordered from vendors."}>
        <Lines label="Items needed" lines={items} columns={COLUMNS} />
      </Section>
      <StockCheck id={order.id} stock={stock.data} />
      {vendorOrders.length > 0 && (
        <Section title="Vendor POs for this order">
          <ul className="picks">{vendorOrders.map((p) => <li key={p.id} className="field-row"><Link className="link" href={`/supply-chain/purchase-orders/${p.id}`}>{p.poNumber}</Link><StatusBadge kind="PurchaseOrder" status={p.status} /></li>)}</ul>
        </Section>
      )}
    </RecordPage>
  );
}
