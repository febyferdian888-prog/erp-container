"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCanEdit } from "@/components/permissions";
import { PurchaseOrderPicker, WarehousePicker, type PurchaseOrderRow, type WarehouseRow } from "@/components/pickers";
import { Field, Lines, Loaded, RecordPage, Section, Value, type LineColumn } from "@/components/record";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Badge } from "@/components/ui/status-badge";
import { ask, askText } from "@/lib/dialog";
import { counted, isoDate, jumlah, tanggal } from "@/lib/format";
import { CONDITION, word } from "@/lib/labels";
import { send, useChoices, useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { toast } from "@/lib/toast";
import { useRecordForm } from "@/lib/use-record-form";

interface Claim {
  id: string;
  claimNumber: string;
  status: "open" | "resolved" | "rejected";
  reason: string | null;
  resolutionNotes: string | null;
}

interface Receipt {
  id: string;
  companyId: string;
  receiptNumber: string;
  receiptDate: string;
  poId: string;
  purchaseOrder: { poNumber: string; supplier: { name: string } };
  warehouseId: string | null;
  warehouse: { name: string } | null;
  status: string;
  notes: string | null;
  autoCreated: boolean;
  stockApplied: boolean;
  inspectedByName: string | null;
  inspectedAt: string | null;
  items: { id: string; partNumber: string | null; description: string; ordered: number; arrived: number; quantity: string; unit: string | null; condition: string; notes: string | null }[];
  claims: Claim[];
}

interface Line {
  id?: string;
  poItemId?: string;
  productId?: string | null;
  partNumber: string;
  description: string;
  unit: string;
  ordered: number;
  /** Still expected from the vendor before this receipt. */
  left: number;
  quantity: number;
  condition: string;
  notes: string;
}

const fromOrder = (p: PurchaseOrderRow) => ({
  poId: p.id,
  lines: p.items
    .map((i): Line => {
      const left = Math.max(Number(i.quantity) - Number(i.receivedQty), 0);
      return { poItemId: i.id, productId: i.productId, partNumber: i.partNumber ?? "", description: i.description, unit: i.unit ?? "pcs", ordered: Number(i.quantity), left, quantity: left, condition: "good", notes: "" };
    })
    .filter((l) => l.left > 0),
});

const goods: LineColumn<Line> = {
  label: "Item",
  full: true,
  cell: (l) => <div className="cell">{l.description}{l.partNumber && <span className="block text-ink-2">{l.partNumber}</span>}</div>,
};
const text = (label: string, of: (l: Line) => string, more?: Partial<LineColumn<Line>>): LineColumn<Line> => ({ label, ...more, cell: (l) => <span className="cell block">{of(l)}</span> });
const COUNTING: LineColumn<Line>[] = [
  goods,
  text("Still on order", (l) => jumlah(l.left), { width: "104px", num: true }),
  { label: "Arrived", width: "100px", num: true, cell: (l, put) => <NumberInput value={l.quantity} onValue={(quantity) => put({ quantity })} /> },
  text("Unit", (l) => l.unit, { width: "78px" }),
  { label: "Condition", width: "140px", cell: (l, put) => <Select value={l.condition} onChange={(e) => put({ condition: e.target.value })}>{Object.entries(CONDITION).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select> },
  { label: "Note", width: "200px", cell: (l, put) => <Input value={l.notes} onChange={(e) => put({ notes: e.target.value })} /> },
];
const COUNTED: LineColumn<Line>[] = [
  goods,
  text("Ordered", (l) => jumlah(l.ordered), { width: "96px", num: true }),
  text("Arrived", (l) => jumlah(l.quantity), { width: "90px", num: true }),
  text("Unit", (l) => l.unit, { width: "78px" }),
  { label: "Condition", width: "120px", cell: (l) => <span className="cell block">{l.condition === "good" ? word(CONDITION, l.condition) : <Badge tone="warning">{word(CONDITION, l.condition)}</Badge>}</span> },
  text("Note", (l) => l.notes || "-", { width: "200px" }),
];

export function GoodsReceiptForm({ id }: { id?: string }) {
  const poId = useSearchParams().get("poId");
  const record = useRecords<Receipt>(id ? `/api/goods-receipts/${id}` : null);
  const orders = useChoices<PurchaseOrderRow>(id || !poId ? null : "/api/purchase-orders");
  const warehouses = useChoices<WarehouseRow>("/api/warehouses");
  return (
    <Loaded of={[record, orders, warehouses]}>
      {() => <Sheet record={record.data} order={orders.data?.find((p) => p.id === poId)} warehouses={warehouses.data ?? []} />}
    </Loaded>
  );
}

function Sheet({ record, order, warehouses }: { record?: Receipt; order?: PurchaseOrderRow; warehouses: WarehouseRow[] }) {
  const router = useRouter();
  const applied = !!record?.stockApplied;
  const form = useRecordForm({
    api: "/api/goods-receipts",
    list: "/supply-chain/goods-receipts",
    noun: "Goods receipt",
    record,
    make: (g) => ({
      poId: g?.poId ?? "",
      warehouseId: g ? g.warehouseId ?? "" : warehouses.length === 1 ? warehouses[0].id : "",
      receiptDate: isoDate(g && (g.stockApplied || !g.autoCreated) ? g.receiptDate : new Date()),
      notes: g?.notes ?? "",
      lines: (g?.items ?? []).map((i): Line => ({ id: i.id, partNumber: i.partNumber ?? "", description: i.description, unit: i.unit ?? "", ordered: i.ordered, left: Math.max(i.ordered - i.arrived, 0), quantity: Number(i.quantity), condition: i.condition, notes: i.notes ?? "" })),
      ...(order && fromOrder(order)),
    }),
    body: ({ lines, ...d }) => ({ ...d, warehouseId: d.warehouseId || null, items: record ? lines : lines.filter((l) => l.quantity > 0) }),
    check: (d) => (!d.poId ? "Choose the PO whose goods have arrived." : d.lines.some((l) => l.quantity > 0) ? undefined : "Enter the quantity received for at least one item."),
  });
  const { draft, set, bind, pick, act, busy } = form;
  const status = applied && record.status === "draft" ? "received" : record?.status ?? "draft";

  const choose = (poId: string, row?: PurchaseOrderRow) => {
    if (row?.stage.receiptId) {
      toast.info("This PO already has a draft receipt, so that draft was opened.");
      router.replace(`/supply-chain/goods-receipts/${row.stage.receiptId}`);
      return;
    }
    set(row ? fromOrder(row) : { poId, lines: [] });
  };

  const confirm = async () => {
    const place = warehouses.find((w) => w.id === draft.warehouseId)?.name;
    const short = draft.lines.filter((l) => l.quantity < l.left).length;
    const yes = await ask({
      title: `Confirm ${record?.receiptNumber}?`,
      text: [
        place ? `Stock in ${place} goes up by the quantities received.` : "No warehouse is chosen, so stock does not go up.",
        short > 0 ? `${counted(short, "item")} arrived short of the order; a new draft receipt is created for the rest.` : "",
        "After this, the quantities and warehouse cannot be changed.",
      ].filter(Boolean).join(" "),
      confirm: "Confirm goods arrived",
    });
    if (yes) act({ status: "received" }, "Receipt confirmed");
  };
  const reject = async () => {
    const yes = await ask({
      title: `Reject ${record?.receiptNumber}?`,
      text: "The receipt is marked as rejected. Stock already added does not go down on its own; record returned goods as a stock movement.",
      confirm: "Reject receipt",
      tone: "danger",
    });
    if (yes) act({ status: "rejected" }, "Receipt rejected");
  };

  return (
    <RecordPage
      form={form}
      title={record?.receiptNumber ?? "New goods receipt"}
      kind="Goods receipt"
      listLabel="Goods receipts"
      api="/api/goods-receipts"
      area={["purchasing"]}
      type="GoodsReceipt"
      files
      status={{ kind: "GoodsReceipt", value: status }}
      notices={record && !applied && <p className="note" data-tone="warning">The quantities below still match the order and stock has not gone up. Count the goods that actually arrived, correct any differences, then confirm.</p>}
      actions={record && (
        <>
          {!applied && <Button type="button" disabled={!!busy} onClick={confirm}>Confirm goods arrived</Button>}
          {applied && status === "received" && <Button type="button" disabled={!!busy} onClick={() => act({ status: "inspected" }, "Inspection recorded")}>Inspected</Button>}
          {status === "inspected" && <Button type="button" disabled={!!busy} onClick={() => act({ status: "accepted" }, "Goods marked as passed inspection")}>Passed inspection</Button>}
          {applied && ["received", "inspected"].includes(status) && <Button type="button" variant="outline" disabled={!!busy} onClick={reject}>Reject</Button>}
        </>
      )}
      pdf={record && `/api/goods-receipts/${record.id}/pdf`}
      remove={record && { rule: REMOVAL.GoodsReceipt, row: record }}
      after={record?.claims.map((c) => <ClaimCard key={c.id} claim={c} />)}
    >
      <Section fields>
        {record
          ? <Value label="From PO"><Link className="link" href={`/supply-chain/purchase-orders/${record.poId}`}>{record.purchaseOrder.poNumber}</Link>, {record.purchaseOrder.supplier.name}</Value>
          : <Field label="From PO" required hint="Goods not yet arrived are copied automatically."><PurchaseOrderPicker value={draft.poId} onChange={choose} only={(p) => ["sent", "confirmed", "partial_received"].includes(p.status)} /></Field>}
        {applied
          ? <Value label="Date received">{tanggal(record.receiptDate)}</Value>
          : <Field label="Date received" required><Input {...bind("receiptDate")} type="date" /></Field>}
        {applied
          ? <Value label="Warehouse">{record.warehouse?.name ?? "Not added to stock"}</Value>
          : <Field label="Warehouse" hint={draft.warehouseId ? undefined : "Without a warehouse, stock does not go up."}><WarehousePicker {...pick("warehouseId")} known={record?.warehouse?.name} placeholder="Do not add to stock" /></Field>}
        {record?.inspectedByName && <Value label="Inspected by">{record.inspectedByName}{record.inspectedAt ? `, ${tanggal(record.inspectedAt)}` : ""}</Value>}
      </Section>
      <Section title="Goods arrived" note={applied ? undefined : "Damaged goods do not enter stock. A vendor claim is created as soon as the inspection is recorded."}>
        <Lines label="Goods arrived" lines={draft.lines} onChange={(lines) => set({ lines })} columns={applied ? COUNTED : COUNTING} empty="Choose the PO first." />
      </Section>
      <Section title="Note"><Textarea {...bind("notes")} rows={2} aria-label="Note" /></Section>
    </RecordPage>
  );
}

const CLAIM = { open: { label: "Open", tone: "warning" }, resolved: { label: "Resolved", tone: "success" }, rejected: { label: "Cancelled", tone: "neutral" } } as const;

/** Claim to the vendor for goods that came damaged or incomplete. */
function ClaimCard({ claim }: { claim: Claim }) {
  const mayEdit = useCanEdit(["purchasing"]);
  const [busy, setBusy] = useState(false);
  const state = CLAIM[claim.status];

  const close = async (status: "resolved" | "rejected") => {
    const done = status === "resolved";
    const resolutionNotes = await askText({
      title: done ? `Resolve claim ${claim.claimNumber}?` : `Cancel claim ${claim.claimNumber}?`,
      input: { label: done ? "Vendor's resolution" : "Reason for cancelling", placeholder: done ? "For example: replacement of 2 pcs sent" : undefined },
      confirm: done ? "Claim resolved" : "Cancel claim",
      tone: done ? "default" : "danger",
    });
    if (resolutionNotes === null) return;
    setBusy(true);
    try {
      await send(`/api/supplier-claims/${claim.id}`, "PUT", { status, resolutionNotes });
      toast.success(done ? "Claim resolved" : "Claim cancelled");
    } catch (reason) {
      toast.error((reason as Error).message);
    }
    setBusy(false);
  };

  return (
    <div className="sheet">
      <Section title={`Vendor claim ${claim.claimNumber}`} tools={<Badge tone={state.tone}>{state.label}</Badge>}>
        {claim.reason && <p>{claim.reason}</p>}
        {claim.resolutionNotes && <p className="sec-note mt-1">Resolution: {claim.resolutionNotes}</p>}
        {claim.status === "open" && mayEdit && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={busy} onClick={() => void close("resolved")}>Resolved by vendor</Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void close("rejected")}>Cancel claim</Button>
          </div>
        )}
      </Section>
    </div>
  );
}
