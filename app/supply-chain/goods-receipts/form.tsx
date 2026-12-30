"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ClaimActions } from "@/components/claim-actions";
import { PurchaseOrderPicker, WarehousePicker, type PurchaseOrderRow, type WarehouseRow } from "@/components/pickers";
import { Field, Lines, Loaded, RecordPage, Section, Value, type LineColumn } from "@/components/record";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Badge, StatusBadge } from "@/components/ui/status-badge";
import { ask } from "@/lib/dialog";
import { counted, isoDate, jumlah, tanggal } from "@/lib/format";
import { useChoices, useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { toast } from "@/lib/toast";
import { useRecordForm } from "@/lib/use-record-form";

interface Claim {
  id: string;
  claimNumber: string;
  status: string;
  reason: string | null;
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
  items: { id: string; partNumber: string | null; description: string; ordered: number; arrived: number; quantity: string; rejectedQty: string; unit: string | null; condition: string; notes: string | null }[];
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
  /** Part of what arrived that does not match the PO and goes back to the vendor. */
  rejected: number;
  notes: string;
}

const fromOrder = (p: PurchaseOrderRow) => ({
  poId: p.id,
  lines: p.items
    .map((i): Line => {
      const left = Math.max(Number(i.quantity) - Number(i.receivedQty), 0);
      return { poItemId: i.id, productId: i.productId, partNumber: i.partNumber ?? "", description: i.description, unit: i.unit ?? "pcs", ordered: Number(i.quantity), left, quantity: left, rejected: 0, notes: "" };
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
  { label: "Rejected", width: "100px", num: true, cell: (l, put) => <NumberInput value={l.rejected} max={l.quantity} onValue={(rejected) => put({ rejected })} /> },
  { label: "Note", width: "220px", cell: (l, put) => <Input value={l.notes} placeholder={l.rejected > 0 ? "What is wrong with it" : undefined} onChange={(e) => put({ notes: e.target.value })} /> },
];
const COUNTED: LineColumn<Line>[] = [
  goods,
  text("Ordered", (l) => jumlah(l.ordered), { width: "96px", num: true }),
  text("Arrived", (l) => jumlah(l.quantity), { width: "90px", num: true }),
  text("Unit", (l) => l.unit, { width: "78px" }),
  { label: "Rejected", width: "96px", num: true, cell: (l) => <span className="cell block">{l.rejected > 0 ? <Badge tone="warning">{jumlah(l.rejected)}</Badge> : "-"}</span> },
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
  const trouble = (d: { poId: string; lines: Line[] }) => {
    if (!d.poId) return "Choose the PO whose goods have arrived.";
    if (!d.lines.some((l) => l.quantity > 0)) return "Enter the quantity received for at least one item.";
    const bare = applied ? undefined : d.lines.find((l) => l.rejected > 0 && !l.notes.trim());
    return bare && `Write what is wrong with "${bare.description}", so Purchasing can claim it from the vendor.`;
  };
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
      lines: (g?.items ?? []).map((i): Line => ({ id: i.id, partNumber: i.partNumber ?? "", description: i.description, unit: i.unit ?? "", ordered: i.ordered, left: Math.max(i.ordered - i.arrived, 0), quantity: Number(i.quantity), rejected: Number(i.rejectedQty) || (i.condition === "defect" ? Number(i.quantity) : 0), notes: i.notes ?? "" })),
      ...(order && fromOrder(order)),
    }),
    body: ({ lines, ...d }) => ({ ...d, warehouseId: d.warehouseId || null, items: (record ? lines : lines.filter((l) => l.quantity > 0)).map(({ rejected, ...l }) => ({ ...l, rejectedQty: rejected })) }),
    check: trouble,
  });
  const { draft, set, setError, bind, pick, act, busy } = form;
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
    const problem = trouble(draft);
    if (problem) return setError(problem);
    const place = warehouses.find((w) => w.id === draft.warehouseId)?.name;
    const refused = draft.lines.filter((l) => l.rejected > 0).length;
    const short = draft.lines.filter((l) => l.quantity - l.rejected < l.left).length;
    const yes = await ask({
      title: `Confirm ${record?.receiptNumber}?`,
      text: [
        place ? `Stock in ${place} goes up by the quantities that match the PO.` : "No warehouse is chosen, so stock does not go up.",
        refused > 0 ? `${counted(refused, "item")} with rejected goods: Purchasing gets a claim to settle with the vendor.` : "",
        short > 0 ? `${counted(short, "item")} still owed by the vendor; a new draft receipt is created for the rest.` : "",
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
      area={["warehouse"]}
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
      <Section title="Goods arrived" note={applied ? undefined : "Compare with the PO. Rejected goods do not enter stock, Purchasing claims them from the vendor."}>
        <Lines label="Goods arrived" lines={draft.lines} onChange={(lines) => set({ lines })} columns={applied ? COUNTED : COUNTING} empty="Choose the PO first." />
      </Section>
      <Section title="Note"><Textarea {...bind("notes")} rows={2} aria-label="Note" /></Section>
    </RecordPage>
  );
}

/** Claim to the vendor for goods that did not match the PO. */
function ClaimCard({ claim }: { claim: Claim }) {
  return (
    <div className="sheet">
      <Section title={`Vendor claim ${claim.claimNumber}`} tools={<StatusBadge kind="SupplierClaim" status={claim.status} />}>
        {claim.reason && <p>{claim.reason}</p>}
        <p className="sec-note mt-1"><Link className="link" href="/supply-chain/claims">All vendor claims</Link></p>
        <div className="mt-3"><ClaimActions claim={claim} /></div>
      </Section>
    </div>
  );
}
