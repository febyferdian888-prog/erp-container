"use client";

import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Ban, RotateCcw } from "lucide-react";
import { useCanEdit } from "@/components/permissions";
import { CustomerPicker, OrderPicker, WarehousePicker, type WarehouseRow } from "@/components/pickers";
import { Field, Lines, Loaded, RecordPage, Section, Value, type LineColumn } from "@/components/record";
import { FlowNotes, signDelivery, SignOff, useFlow } from "@/components/record/flow";
import { goodsOf, lineTrouble, nameColumn, newGoods, partColumn, quantityColumn, unitColumn, type Goods } from "@/components/record/goods";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { ask } from "@/lib/dialog";
import { NumberInput } from "@/components/ui/number-input";
import { isoDate, jumlah } from "@/lib/format";
import { request, send, useChoices, useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import type { LineStock } from "@/lib/stock-check";
import { useRecordForm } from "@/lib/use-record-form";

interface Item {
  id?: string;
  soItemId?: string | null;
  partNumber: string | null;
  description: string;
  quantity: string;
  unit: string | null;
  notes?: string | null;
}

interface Delivery {
  id: string;
  companyId: string;
  deliveryNumber: string;
  customerId: string;
  customer: { name: string };
  soId: string | null;
  salesOrder: { soNumber: string; billing: string } | null;
  invoiceId: string | null;
  warehouseId: string | null;
  deliveryDate: string;
  vehicleNumber: string | null;
  driverName: string | null;
  shippingAddress: string | null;
  shipmentByName: string | null;
  acknowledgedByName: string | null;
  receivedByName: string | null;
  status: string;
  /** Null on delivery orders from before the current process; those keep their old form. */
  flow: number | null;
  receivedAt: string | null;
  notes: string | null;
  items: Item[];
}

interface Order {
  id: string;
  soNumber: string;
  customerId: string;
  customer: { name: string };
  items: Item[];
}

interface OrderStock {
  applies: boolean;
  waived: boolean;
  lines: (LineStock & { drafted: number })[];
}

interface Line extends Goods {
  notes: string;
  soItemId: string;
  /** Still to deliver on the order, and how much of it is in the warehouse. */
  left?: number;
  ready?: number;
}

const blank = (): Line => ({ ...newGoods, notes: "", soItemId: "" });
const COLUMNS = [partColumn<Line>(), nameColumn<Line>({ key: "notes", label: "Note" }), quantityColumn<Line>("Shipped"), unitColumn<Line>()];
const lineOf = (i: Item): Line => ({ ...goodsOf(i), notes: i.notes ?? "", soItemId: i.soItemId ?? "" });
const goods: LineColumn<Line> = { label: "Item", full: true, cell: (l) => <div className="cell">{l.description}{l.partNumber && <span className="block text-ink-2">{l.partNumber}</span>}</div> };
const figure = (label: string, of: (l: Line) => number | undefined): LineColumn<Line> => ({ label, width: "104px", num: true, cell: (l) => <span className="cell block">{of(l) === undefined ? "-" : jumlah(of(l)!)}</span> });
const unit: LineColumn<Line> = { label: "Unit", width: "78px", cell: (l) => <span className="cell block">{l.unit}</span> };
/** Goods come from the order; Warehouse only decides how many leave now. */
const PICKING: LineColumn<Line>[] = [
  goods,
  figure("To deliver", (l) => l.left),
  figure("In stock", (l) => l.ready),
  { label: "Ship now", width: "100px", num: true, cell: (l, put) => <NumberInput value={l.quantity} max={l.left} onValue={(quantity) => put({ quantity })} /> },
  unit,
  { label: "Note", width: "200px", cell: (l, put) => <Input value={l.notes} onChange={(e) => put({ notes: e.target.value })} /> },
];
const SHIPPED: LineColumn<Line>[] = [goods, figure("Shipped", (l) => l.quantity), unit, { label: "Note", width: "200px", cell: (l) => <span className="cell block">{l.notes || "-"}</span> }];

/** What is left of the order. Goods in the warehouse are filled in, the rest starts at zero. */
function fromOrder(o: Order, stock: OrderStock) {
  const lines = stock.applies
    ? stock.lines.map((s): Line => {
        const left = Math.max(0, s.quantity - s.issued - s.drafted);
        const ready = Math.max(0, s.ready - s.drafted);
        return { ...goodsOf(s), notes: "", soItemId: s.id, left, ready, quantity: Math.min(left, ready) };
      }).filter((l) => l.left! > 0)
    : o.items.map((i): Line => ({ ...goodsOf(i), notes: "", soItemId: i.id ?? "", left: Number(i.quantity) }));
  return { soId: o.id, customerId: o.customerId, lines };
}
/** Stages of delivery orders from before the current process. */
const NEXT: Record<string, { to: string; label: string; done: string }> = {
  draft: { to: "in_transit", label: "Dispatch", done: "Delivery order in transit" },
  in_transit: { to: "delivered", label: "Arrived", done: "Goods marked as arrived" },
  delivered: { to: "accepted", label: "Accepted by customer", done: "Goods marked as accepted by the customer" },
};

export function DeliveryForm({ id }: { id?: string }) {
  const soId = useSearchParams().get("soId");
  const record = useRecords<Delivery>(id ? `/api/deliveries/${id}` : null);
  const from = id ? record.data?.flow != null && record.data.status === "draft" ? record.data.soId : null : soId;
  const order = useRecords<Order>(from ? `/api/sales-orders/${from}` : null);
  const stock = useRecords<OrderStock>(from ? `/api/sales-orders/${from}/stock` : null);
  const warehouses = useChoices<WarehouseRow>(id ? null : "/api/warehouses");
  return (
    <Loaded of={[record, order, stock, warehouses]}>
      {() => <Sheet record={record.data} order={order.data} stock={stock.data} place={warehouses.data?.length === 1 ? warehouses.data[0].id : ""} />}
    </Loaded>
  );
}

function Sheet({ record, order, stock, place }: { record?: Delivery; order?: Order; stock?: OrderStock; place: string }) {
  const old = !!record && record.flow === null;
  const mayBill = useCanEdit(["sales", "finance"]);
  const flow = useFlow("Delivery", old ? undefined : record?.id);
  const opened = (lines: Line[]) => lines.map((l) => {
    const s = stock?.lines.find((x) => x.id === l.soItemId);
    return s ? { ...l, left: s.quantity - s.issued - s.drafted + l.quantity, ready: s.ready } : l;
  });
  const form = useRecordForm({
    api: "/api/deliveries",
    list: "/sales/delivery",
    noun: "Delivery order",
    record,
    make: (d) => ({
      soId: d?.soId ?? "",
      customerId: d?.customerId ?? "",
      warehouseId: d ? d.warehouseId ?? "" : place,
      deliveryDate: isoDate(d?.deliveryDate ?? new Date()),
      vehicleNumber: d?.vehicleNumber ?? "",
      driverName: d?.driverName ?? "",
      shippingAddress: d?.shippingAddress ?? "",
      shipmentByName: d?.shipmentByName ?? "",
      acknowledgedByName: d?.acknowledgedByName ?? "",
      receivedByName: d?.receivedByName ?? "",
      status: d?.status ?? "draft",
      notes: d?.notes ?? "",
      lines: d ? opened(d.items.map(lineOf)) : [],
      ...(!d && order && stock && fromOrder(order, stock)),
    }),
    body: ({ lines, ...d }) => ({
      ...d,
      soId: d.soId || null,
      warehouseId: d.warehouseId || null,
      invoiceId: record?.invoiceId ?? null,
      items: (old ? lines : lines.filter((l) => l.quantity > 0)).map(({ soItemId, partNumber, description, quantity, unit, notes }, i) => ({ ...(old ? {} : { soItemId }), partNumber: partNumber || null, description, quantity, unit, notes, lineNumber: i + 1 })),
    }),
    check: (d) => {
      if (old) return !d.customerId ? "Choose the customer first." : lineTrouble(d.lines);
      if (!d.soId) return "Choose the Sales Order these goods are for.";
      return d.lines.some((l) => l.quantity > 0) ? undefined : "Enter how many of at least one item leave now.";
    },
  });
  const { draft, set, setError, bind, pick, act, step, busy } = form;
  const source = useFlow("SalesOrder", record ? undefined : draft.soId || undefined);
  const status = record?.status ?? "draft";
  const next = old ? NEXT[status] : undefined;
  const planned = status === "draft";
  const move = (to: string, done: string) => (old ? act({ status: to }, done) : step(`/api/deliveries/${record!.id}/move`, { to }, done));

  const chooseOrder = async (soId: string) => {
    set({ soId, lines: [] });
    if (!soId) return;
    try {
      const [o, s] = await Promise.all([request<Order>(`/api/sales-orders/${soId}`), request<OrderStock>(`/api/sales-orders/${soId}/stock`)]);
      set(fromOrder(o, s));
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  const issue = async () => {
    const yes = await ask({
      title: `Issue the goods of ${record?.deliveryNumber}?`,
      text: "Stock goes down by the quantities on this delivery order and they can no longer be changed. Print the delivery order for the driver.",
      confirm: "Issue goods",
    });
    if (yes) await move("in_transit", "Goods issued, stock is updated");
  };
  const cancelled = status === "cancelled";

  const cancel = async () => {
    const yes = await ask({
      title: `Cancel delivery order ${record?.deliveryNumber}?`,
      text: `Its items count as undelivered again${record?.warehouseId && !(planned && !old) ? ", and the stock issued returns to the warehouse" : ""}.`,
      confirm: "Cancel delivery order",
      tone: "danger",
    });
    if (yes) await move("cancelled", "Delivery order cancelled");
  };

  return (
    <RecordPage
      form={form}
      title={record?.deliveryNumber ?? "New delivery order"}
      kind={record?.salesOrder ? `Delivery order for ${record.salesOrder.soNumber}` : "Delivery order"}
      listLabel="Delivery orders"
      api="/api/deliveries"
      area={["warehouse"]}
      type="Delivery"
      files
      status={{ kind: "Delivery", value: status, onMove: old ? ((to) => act({ status: to }, "Delivery order stage updated")) : undefined }}
      notices={!old && (record ? <FlowNotes state={flow} only={planned ? ["order.payment", "order.goods"] : []} /> : <><FlowNotes state={source} ahead only={["order.payment"]} />{stock?.applies && draft.lines.some((l) => (l.ready ?? 0) < (l.left ?? 0)) && !stock.waived && <p className="note" data-tone="warning">Part of this order is not in the warehouse yet. Ship what is ready, or request the rest from Purchasing first.</p>}</>)}
      follow={record && !old && status === "accepted" && mayBill && record.soId && record.salesOrder?.billing !== "cbd" && <Button asChild><Link href={`/finance/invoices/new?soId=${record.soId}`}>Create invoice</Link></Button>}
      actions={record && (
        <>
          {next && <Button type="button" disabled={!!busy} onClick={() => act({ status: next.to }, next.done)}>{next.label}</Button>}
          {!old && planned && <Button type="button" disabled={!!busy} onClick={() => void issue()}>Issue goods</Button>}
          {!old && status === "in_transit" && <Button type="button" variant="outline" disabled={!!busy} onClick={() => move("delivered", "Goods marked as arrived")}>Arrived at customer</Button>}
        </>
      )}
      after={record && !old && ["in_transit", "delivered", "accepted"].includes(status) && (
        <SignOff
          title="Signed by the customer"
          note="Enter the name and date from the signed delivery order, then attach the scan. The order can be invoiced once every delivery order is signed."
          area={["warehouse", "sales"]}
          nameLabel="Received by"
          dateLabel="Date signed"
          confirm="Record signature"
          signed={status === "accepted" ? { name: record.receivedByName, date: record.receivedAt } : null}
          signedText="Goods received by"
          onSign={signDelivery(record.id)}
          done="Customer signature recorded"
          onUndo={() => send(`/api/deliveries/${record.id}/move`, "POST", { to: "delivered" })}
        />
      )}
      pdf={record && `/api/deliveries/${record.id}/pdf`}
      menu={record && [cancelled
        ? { label: "Return to Draft", icon: RotateCcw, onSelect: () => void move("draft", "Delivery order returned to draft"), edits: true }
        : { label: "Cancel delivery order", icon: Ban, onSelect: cancel, edits: true }]}
      remove={record && { rule: REMOVAL.Delivery, row: record }}
    >
      <Section fields>
        {!record && (
          <Field label="Sales Order" required hint="Items still to deliver are copied automatically.">
            <OrderPicker value={draft.soId} onChange={(soId) => void chooseOrder(soId)} only={(o) => !o.progress?.service && ["confirmed", "partially_delivered"].includes(o.status)} />
          </Field>
        )}
        {record?.salesOrder && <Value label="Sales Order"><Link className="link" href={`/supply-chain/sales-orders/${record.soId}`}>{record.salesOrder.soNumber}</Link></Value>}
        <Field label="Delivery date" required><Input {...bind("deliveryDate")} type="date" /></Field>
        <Field label="Customer" required><CustomerPicker {...pick("customerId")} known={record?.customer.name} disabled={!old || !!draft.soId} /></Field>
        {old
          ? <Field label="From warehouse" hint="If chosen, stock of items with a registered part number goes down right away."><WarehousePicker {...pick("warehouseId")} placeholder="Do not reduce stock" /></Field>
          : <Field label="From warehouse" required hint={planned ? "Stock goes down when the goods are issued." : undefined}><WarehousePicker {...pick("warehouseId")} disabled={!planned} /></Field>}
        <Field label="Delivery address" hint="Leave empty to use the customer's address."><Textarea {...bind("shippingAddress")} rows={2} /></Field>
        <Field label="Vehicle number"><Input {...bind("vehicleNumber")} placeholder="B 1234 XYZ" /></Field>
        <Field label="Driver"><Input {...bind("driverName")} /></Field>
      </Section>
      <Section title="Items to deliver">
        {old
          ? <Lines label="Items to deliver" lines={draft.lines} onChange={(lines) => set({ lines })} columns={COLUMNS} blank={blank} addLabel="Add item" />
          : <Lines label="Items to deliver" lines={draft.lines} onChange={(lines) => set({ lines })} columns={planned ? PICKING : SHIPPED} empty={draft.soId ? "Everything on this order is already on a delivery order." : "Choose the Sales Order first."} />}
      </Section>
      <Section title="Signatures on the delivery order" fields>
        <Field label="Shipping department"><Input {...bind("shipmentByName")} /></Field>
        <Field label="Acknowledged by"><Input {...bind("acknowledgedByName")} /></Field>
        {old && <Field label="Recipient name" hint="Fill this in after the goods have actually been received."><Input {...bind("receivedByName")} /></Field>}
        <Field label="Note"><Textarea {...bind("notes")} rows={2} /></Field>
      </Section>
    </RecordPage>
  );
}
