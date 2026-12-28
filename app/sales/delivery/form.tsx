"use client";

import { useSearchParams } from "next/navigation";
import { Ban, RotateCcw } from "lucide-react";
import { CustomerPicker, OrderPicker, WarehousePicker, type OrderRow } from "@/components/pickers";
import { Field, Lines, Loaded, RecordPage, Section } from "@/components/record";
import { goodsOf, lineTrouble, nameColumn, newGoods, partColumn, quantityColumn, unitColumn, type Goods } from "@/components/record/goods";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { ask } from "@/lib/dialog";
import { isoDate } from "@/lib/format";
import { useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { useRecordForm } from "@/lib/use-record-form";

interface Item {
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
  salesOrder: { soNumber: string } | null;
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
  notes: string | null;
  items: Item[];
}

interface Order extends OrderRow {
  items: Item[];
}

interface Line extends Goods {
  notes: string;
}

const blank = (): Line => ({ ...newGoods, notes: "" });
const COLUMNS = [partColumn<Line>(), nameColumn<Line>({ key: "notes", label: "Note" }), quantityColumn<Line>("Shipped"), unitColumn<Line>()];
const fromOrder = (o: Order) => ({ soId: o.id, customerId: o.customerId, lines: o.items.map((i): Line => ({ ...goodsOf(i), notes: "" })) });
const NEXT: Record<string, { to: string; label: string; done: string }> = {
  draft: { to: "in_transit", label: "Dispatch", done: "Delivery order in transit" },
  in_transit: { to: "delivered", label: "Arrived", done: "Goods marked as arrived" },
  delivered: { to: "accepted", label: "Accepted by customer", done: "Goods marked as accepted by the customer" },
};

export function DeliveryForm({ id }: { id?: string }) {
  const soId = useSearchParams().get("soId");
  const record = useRecords<Delivery>(id ? `/api/deliveries/${id}` : null);
  const order = useRecords<Order>(!id && soId ? `/api/sales-orders/${soId}` : null);
  return <Loaded of={[record, order]}>{() => <Sheet record={record.data} order={order.data} />}</Loaded>;
}

function Sheet({ record, order }: { record?: Delivery; order?: Order }) {
  const form = useRecordForm({
    api: "/api/deliveries",
    list: "/sales/delivery",
    noun: "Delivery order",
    record,
    make: (d) => ({
      soId: d?.soId ?? "",
      customerId: d?.customerId ?? "",
      warehouseId: d?.warehouseId ?? "",
      deliveryDate: isoDate(d?.deliveryDate ?? new Date()),
      vehicleNumber: d?.vehicleNumber ?? "",
      driverName: d?.driverName ?? "",
      shippingAddress: d?.shippingAddress ?? "",
      shipmentByName: d?.shipmentByName ?? "",
      acknowledgedByName: d?.acknowledgedByName ?? "",
      receivedByName: d?.receivedByName ?? "",
      status: d?.status ?? "draft",
      notes: d?.notes ?? "",
      lines: d ? d.items.map((i): Line => ({ ...goodsOf(i), notes: i.notes ?? "" })) : [blank()],
      ...(order && fromOrder(order)),
    }),
    body: ({ lines, ...d }) => ({
      ...d,
      soId: d.soId || null,
      warehouseId: d.warehouseId || null,
      invoiceId: record?.invoiceId ?? null,
      items: lines.map((l, i) => ({ ...l, lineNumber: i + 1, partNumber: l.partNumber || null })),
    }),
    check: (d) => (!d.customerId ? "Choose the customer first." : lineTrouble(d.lines)),
  });
  const { draft, set, bind, pick, act, busy } = form;
  const status = record?.status ?? "draft";
  const next = NEXT[status];
  const cancelled = status === "cancelled";

  const cancel = async () => {
    const yes = await ask({
      title: `Cancel delivery order ${record?.deliveryNumber}?`,
      text: `Its items count as undelivered again${record?.warehouseId ? ", and the stock issued returns to the warehouse" : ""}.`,
      confirm: "Cancel delivery order",
      tone: "danger",
    });
    if (yes) act({ status: "cancelled" }, "Delivery order cancelled");
  };

  return (
    <RecordPage
      form={form}
      title={record?.deliveryNumber ?? "New delivery order"}
      kind={record?.salesOrder ? `Delivery order for ${record.salesOrder.soNumber}` : "Delivery order"}
      listLabel="Delivery orders"
      api="/api/deliveries"
      area={["sales"]}
      type="Delivery"
      files
      status={{ kind: "Delivery", value: status, onMove: record && ((to) => act({ status: to }, "Delivery order stage updated")) }}
      actions={record && next && <Button type="button" disabled={!!busy} onClick={() => act({ status: next.to }, next.done)}>{next.label}</Button>}
      pdf={record && `/api/deliveries/${record.id}/pdf`}
      menu={record && [cancelled
        ? { label: "Return to Draft", icon: RotateCcw, onSelect: () => act({ status: "draft" }, "Delivery order returned to draft"), edits: true }
        : { label: "Cancel delivery order", icon: Ban, onSelect: cancel, edits: true }]}
      remove={record && { rule: REMOVAL.Delivery, row: record }}
    >
      <Section fields>
        {!record && (
          <Field label="From Sales Order" hint="The customer and items are copied automatically.">
            <OrderPicker value={draft.soId} onChange={(soId, row) => set(row ? fromOrder(row as Order) : { soId })} only={(o) => o.status !== "cancelled"} />
          </Field>
        )}
        <Field label="Delivery date" required><Input {...bind("deliveryDate")} type="date" /></Field>
        <Field label="Customer" required><CustomerPicker {...pick("customerId")} known={record?.customer.name} disabled={!!draft.soId} /></Field>
        <Field label="From warehouse" hint="If chosen, stock of items with a registered part number goes down right away."><WarehousePicker {...pick("warehouseId")} placeholder="Do not reduce stock" /></Field>
        <Field label="Delivery address" hint="Leave empty to use the customer's address."><Textarea {...bind("shippingAddress")} rows={2} /></Field>
        <Field label="Vehicle number"><Input {...bind("vehicleNumber")} placeholder="B 1234 XYZ" /></Field>
        <Field label="Driver"><Input {...bind("driverName")} /></Field>
      </Section>
      <Section title="Items to deliver">
        <Lines label="Items to deliver" lines={draft.lines} onChange={(lines) => set({ lines })} columns={COLUMNS} blank={blank} addLabel="Add item" />
      </Section>
      <Section title="Signatures on the delivery order" fields>
        <Field label="Shipping department"><Input {...bind("shipmentByName")} /></Field>
        <Field label="Acknowledged by"><Input {...bind("acknowledgedByName")} /></Field>
        <Field label="Recipient name" hint="Fill this in after the goods have actually been received."><Input {...bind("receivedByName")} /></Field>
        <Field label="Note"><Textarea {...bind("notes")} rows={2} /></Field>
      </Section>
    </RecordPage>
  );
}
