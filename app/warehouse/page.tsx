"use client";

import Link from "next/link";
import { useCanEdit } from "@/components/permissions";
import { Button } from "@/components/ui/button";
import { Badge, StatusBadge } from "@/components/ui/status-badge";
import { Tabs } from "@/components/ui/tabs";
import { Fact, GoodsList, useWorkTab, WorkList, WorkPage } from "@/components/work";
import { isPast } from "@/lib/due";
import { counted, daysPast, dueText, jumlah, tanggal } from "@/lib/format";
import { useRecords } from "@/lib/records";
import { Arrivals, type Arrival } from "../supply-chain/arrivals";

interface Order {
  id: string;
  soNumber: string;
  deliveryDate: string | null;
  customer: { name: string };
  /** What the customer still has to pay before these goods may leave. */
  hold?: "invoice" | "down payment";
  lines: { id: string; partNumber: string | null; description: string; unit: string | null; quantity: number }[];
}

interface Delivery {
  id: string;
  deliveryNumber: string;
  deliveryDate: string;
  issuedAt: string | null;
  status: string;
  driverName: string | null;
  customer: { name: string };
  salesOrder: { soNumber: string } | null;
  items: { description: string; quantity: number; unit: string | null }[];
}

interface Low {
  id: string;
  quantity: number;
  minimumStock: number;
  warehouse: { name: string };
  product: { id: string; sku: string; name: string; unit: { code: string } };
}

export interface WarehouseWork {
  request: Order[];
  ready: Order[];
  /** In stock, but the customer has to pay first. */
  held: Order[];
  deliveries: Delivery[];
  low: Low[];
}

const TABS = ["request", "goods", "ship", "sign", "low"] as const;

export default function WarehouseDesk() {
  const work = useRecords<WarehouseWork>("/api/warehouse/work");
  const summary = useRecords<{ goods: Arrival[] }>("/api/purchase-orders/scm-summary");
  const mayEdit = useCanEdit(["warehouse"]);
  const { data, error, reload } = work;
  const goods = summary.data?.goods;
  const drafts = data?.deliveries.filter((d) => d.status === "draft");
  const signing = data?.deliveries.filter((d) => d.status !== "draft");
  const toShip = data && drafts && data.ready.length + drafts.length;
  const [tab, setTab] = useWorkTab(TABS, [data?.request.length, goods?.length, toShip, signing?.length, data?.low.length]);
  const late = goods?.filter((g) => isPast(g.deliveryDate)).length ?? 0;

  return (
    <WorkPage
      title="Warehouse workspace"
      tools={mayEdit && (
        <>
          <Button asChild variant="outline"><Link href="/supply-chain/stock/movements/new">Stock movement</Link></Button>
          <Button asChild><Link href="/supply-chain/purchase-requests/new">New Purchase Request</Link></Button>
        </>
      )}
    >
      <Tabs
        cards
        label="Warehouse tasks"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "request", label: "Not in stock", count: data?.request.length, sub: "Orders to request" },
          { key: "goods", label: "Goods to receive", count: goods?.length, sub: <>From vendors{late > 0 && <span className="count-late">{late} past the delivery date</span>}</> },
          { key: "ship", label: "Ready to ship", count: toShip, sub: drafts && (drafts.length ? `${counted(drafts.length, "delivery order")} to issue` : "Goods in stock") },
          { key: "sign", label: "Awaiting signature", count: signing?.length, sub: "Issued to customers" },
          { key: "low", label: "Low stock", count: data?.low.length, sub: "At or below minimum" },
        ]}
      >
        {tab === "request" && (
          <Orders
            title="Ordered items that are not in stock"
            of={{ data: data?.request, error, reload }}
            empty={{ title: "No order is missing goods", text: "Confirmed Sales Orders appear here when their items are not in stock and not requested yet." }}
            action={mayEdit ? { label: "Create Purchase Request", href: (id) => `/supply-chain/purchase-requests/new?soId=${id}` } : undefined}
          />
        )}
        {tab === "goods" && <Arrivals of={{ data: goods, error: summary.error, reload: summary.reload }} mayEdit={mayEdit} />}
        {tab === "ship" && (
          <>
            {!!drafts?.length && <Deliveries title="Delivery orders to issue" of={{ data: drafts, error, reload }} />}
            <Orders
              title="Goods in stock for an order"
              of={{ data: data?.ready, error, reload }}
              empty={{ title: "Nothing is ready to ship", text: "Orders appear here as soon as their goods are in the warehouse." }}
              action={mayEdit ? { label: "Create delivery order", href: (id) => `/sales/delivery/new?soId=${id}` } : undefined}
            />
            {!!data?.held.length && <Orders title="In stock, waiting for the customer's payment" of={{ data: data.held, error, reload }} empty={{ title: "Nothing is waiting", text: "No order in stock is waiting for a payment." }} />}
          </>
        )}
        {tab === "sign" && <Deliveries title="Delivery orders not signed yet" of={{ data: signing, error, reload }} />}
        {tab === "low" && (
          <WorkList
            title="Items at or below their minimum"
            of={{ data: data?.low, error, reload }}
            keyOf={(s) => s.id}
            search={(s) => [s.product.sku, s.product.name, s.warehouse.name]}
            hint="Search code or item"
            tools={mayEdit && !!data?.low.length ? <Button asChild size="sm" variant="soft"><Link href="/supply-chain/purchase-requests/new?restock">Request all</Link></Button> : undefined}
            empty={{ title: "No item is low", text: "Set a minimum level on the Stock page. Items that reach it appear here." }}
          >
            {(s) => (
              <>
                <div className="min-w-0">
                  <p className="task-title"><Link className="link" href={`/operational/products/${s.product.id}`}>{s.product.sku}</Link> {s.product.name}</p>
                  <p className="task-meta">{s.warehouse.name}</p>
                </div>
                <Fact value={`${jumlah(s.quantity)} ${s.product.unit.code}`} note={`Minimum ${jumlah(s.minimumStock)}`} tone={s.quantity <= 0 ? "danger" : undefined} />
              </>
            )}
          </WorkList>
        )}
      </Tabs>
    </WorkPage>
  );
}

interface Source<T> { data: T[] | undefined; error?: string; reload: () => void }

function Orders({ title, of, empty, action }: { title: string; of: Source<Order>; empty: { title: string; text: string }; action?: { label: string; href: (id: string) => string } }) {
  return (
    <WorkList title={title} of={of} keyOf={(o) => o.id} search={(o) => [o.soNumber, o.customer.name, ...o.lines.flatMap((l) => [l.partNumber, l.description])]} hint="Search SO, customer, or item" empty={empty}>
      {(o) => (
        <>
          <div className="min-w-0"><p className="task-title"><Link className="link" href={`/supply-chain/sales-orders/${o.id}`}>{o.soNumber}</Link> {o.customer.name} {o.hold && <Badge tone="warning">{o.hold === "invoice" ? "Awaiting payment" : "Awaiting down payment"}</Badge>}</p></div>
          <Fact value={o.deliveryDate ? tanggal(o.deliveryDate) : "No date"} note={o.deliveryDate ? `Deliver: ${dueText(o.deliveryDate).toLowerCase()}` : "No delivery date set"} tone={o.deliveryDate && daysPast(o.deliveryDate) > 0 ? "danger" : undefined} />
          {action && <div className="task-side"><Button asChild size="sm" variant="soft"><Link href={action.href(o.id)}>{action.label}</Link></Button></div>}
          <div className="task-extra"><GoodsList items={o.lines.map((l) => ({ code: l.partNumber, description: l.description, quantity: l.quantity, unit: l.unit }))} /></div>
        </>
      )}
    </WorkList>
  );
}

function Deliveries({ title, of }: { title: string; of: Source<Delivery> }) {
  return (
    <WorkList
      title={title}
      of={of}
      keyOf={(d) => d.id}
      search={(d) => [d.deliveryNumber, d.customer.name, d.salesOrder?.soNumber, d.driverName, ...d.items.map((i) => i.description)]}
      hint="Search delivery order, customer, or item"
      empty={{ title: "Every delivery order is signed", text: "Issued delivery orders stay here until the customer's signature is recorded." }}
    >
      {(d) => (
        <>
          <div className="min-w-0">
            <p className="task-title"><Link className="link" href={`/sales/delivery/${d.id}`}>{d.deliveryNumber}</Link> {d.customer.name} <StatusBadge kind="Delivery" status={d.status} /></p>
            <p className="task-meta">{[d.salesOrder?.soNumber, d.driverName && `driver ${d.driverName}`].filter(Boolean).join(", ")}</p>
          </div>
          <Fact value={tanggal(d.issuedAt ?? d.deliveryDate)} note={d.issuedAt ? "Issued" : "Planned delivery"} />
          <div className="task-extra"><GoodsList items={d.items} /></div>
        </>
      )}
    </WorkList>
  );
}
