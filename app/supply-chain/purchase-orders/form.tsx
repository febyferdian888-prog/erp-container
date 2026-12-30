"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Ban, Copy, FilePlus2, PackageCheck, RotateCcw } from "lucide-react";
import { useCanEdit } from "@/components/permissions";
import { OrderPicker, SupplierPicker } from "@/components/pickers";
import { Approval, Field, Lines, Loaded, PurchaseSteps, RecordPage, Section, Totals, Value, type LineColumn } from "@/components/record";
import { amountColumn, lineTrouble, nameColumn, newPriced, priceColumn, pricedOf, quantityColumn, renames, sumOf, times, unitColumn, type PricedGoods } from "@/components/record/goods";
import { FlowNotes, useFlow } from "@/components/record/flow";
import { bookOf, PartField, type Part } from "@/components/record/part-field";
import { TermsField } from "@/components/record/terms-field";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Picker } from "@/components/ui/picker";
import { ask } from "@/lib/dialog";
import { counted, isoDate, jumlah, rupiah, tanggal } from "@/lib/format";
import { normPart } from "@/lib/part-match";
import type { PoStage } from "@/lib/po-workflow";
import { renewChoices, request, send, useChoices, useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import type { CoverageItem } from "@/lib/so-procurement";
import { toast } from "@/lib/toast";
import { useRecordForm } from "@/lib/use-record-form";
import { VendorBills } from "./vendor-bills";

interface Item {
  id: string;
  productId: string | null;
  soItemId: string | null;
  partNumber: string | null;
  description: string;
  brand: string | null;
  quantity: string;
  unit: string | null;
  unitPrice: string;
  subtotal: string;
  receivedQty: string;
  notes: string | null;
}

interface Order {
  id: string;
  companyId: string;
  poNumber: string;
  revisionNumber: number;
  supplierId: string;
  supplier: { name: string };
  purchaseRequest: { id: string; requestNumber: string } | null;
  salesOrder: { id: string; soNumber: string } | null;
  sources: { salesOrder: { id: string; soNumber: string } }[];
  poDate: string;
  deliveryDate: string | null;
  paymentTerms: string | null;
  shipToAddress: string | null;
  ppnPercent: string;
  pphPercent: string;
  dpPercent: string;
  status: string;
  notes: string | null;
  items: Item[];
}

/** A sales order with what is still unbought of it. */
interface Need {
  id: string;
  soNumber: string;
  customer: { name: string };
  items: CoverageItem[];
}

interface PurchaseRequest {
  id: string;
  requestNumber: string;
  requestedBy: string | null;
  status: string;
  salesOrder: { id: string; soNumber: string } | null;
  items: { productId: string | null; partNumber: string | null; description: string; quantity: string; unit: string | null; estimatedPrice: string }[];
}

interface Bought {
  productId: string | null;
  lastPrice: number;
  supplierName: string;
  poNumber: string;
  poDate: string;
}

interface Line extends PricedGoods {
  /** Receipts and bills point at this id, so it travels with the line. */
  id?: string;
  productId: string;
  soItemId: string;
  brand: string;
  notes: string;
  receivedQty: number;
}

const blank = (): Line => ({ ...newPriced, productId: "", soItemId: "", brand: "", notes: "", receivedQty: 0 });
const lineOf = (i: Item): Line => ({ ...pricedOf(i), id: i.id, productId: i.productId ?? "", soItemId: i.soItemId ?? "", brand: i.brand ?? "", notes: i.notes ?? "", receivedQty: Number(i.receivedQty) });
const priceOf = (part?: Part) => Number(part?.standardPrice ?? 0);

/** A price the user typed is kept; an empty one, or the old product's own price, follows the new part. */
function withPart(line: Line, partNumber: string, part?: Part, before?: Part): Partial<Line> {
  if (!part) return { partNumber, productId: "" };
  const unitPrice = line.unitPrice && line.unitPrice !== priceOf(before) ? line.unitPrice : priceOf(part);
  return {
    partNumber,
    productId: part.id,
    brand: line.brand || part.brand || "",
    ...(renames(line.description, before) ? { description: part.name, unit: part.unit?.code ?? line.unit } : {}),
    unitPrice,
    subtotal: times(line.quantity, unitPrice),
  };
}

/** What is still unbought, as order lines. The same goods from several orders become one line. */
function fromNeeds(needs: Need[], only: string[], parts?: Map<string, Part>) {
  const open = needs.flatMap((n) => n.items).filter((i) => i.outstandingQty > 0 && (!only.length || only.includes(i.id)));
  const lines = new Map<string, Line>();
  for (const item of open) {
    const key = `${normPart(item.partNumber ?? "") || item.description.trim().toLowerCase()}|${(item.unit ?? "pcs").toLowerCase()}`;
    const same = lines.get(key);
    const part = parts?.get(normPart(item.partNumber ?? ""));
    const quantity = (same?.quantity ?? 0) + item.outstandingQty;
    const unitPrice = priceOf(part);
    lines.set(key, {
      ...blank(),
      partNumber: item.partNumber ?? "",
      productId: part?.id ?? "",
      soItemId: item.id,
      brand: part?.brand ?? "",
      description: item.description,
      unit: item.unit || part?.unit?.code || "pcs",
      quantity,
      unitPrice,
      subtotal: times(quantity, unitPrice),
    });
  }
  // One summed line cannot point at several order lines, so then the whole orders count as bought.
  const merged = lines.size < open.length;
  const rows = [...lines.values()].map((l) => (merged ? { ...l, soItemId: "" } : l));
  return { soIds: needs.map((n) => n.id), lines: rows.length ? rows : [blank()] };
}

const fromRequest = (r: PurchaseRequest) => ({
  prId: r.id,
  lines: r.items.map((i): Line => ({ ...blank(), ...pricedOf({ ...i, unitPrice: i.estimatedPrice }), productId: i.productId ?? "" })),
});

export function PurchaseOrderForm({ id }: { id?: string }) {
  const query = useSearchParams();
  const orders = id ? "" : query.get("soIds") || query.get("soId") || "";
  const copy = id ? null : query.get("copy");
  const prId = id ? null : query.get("prId");
  const record = useRecords<Order>(id ? `/api/purchase-orders/${id}` : null);
  const stage = useRecords<PoStage>(id ? `/api/purchase-orders/${id}/advance` : null);
  const needs = useRecords<Need[]>(orders ? `/api/sales-orders/needs?ids=${orders}` : null);
  const source = useRecords<Order>(copy ? `/api/purchase-orders/${copy}` : null);
  const requests = useChoices<PurchaseRequest>(!id || record.data?.status === "draft" ? "/api/purchase-requests" : null);
  const products = useChoices<Part>(id ? null : "/api/products");
  const only = (query.get("itemIds") ?? "").split(",").filter(Boolean);

  return (
    <Loaded of={[record, stage, needs, source, ...(orders ? [products] : []), ...(prId ? [requests] : [])]}>
      {() => (
        <Sheet
          record={record.data}
          stage={stage.data}
          needs={needs.data}
          products={products.data}
          requests={requests.data?.filter((r) => r.status === "approved" || r.id === record.data?.purchaseRequest?.id)}
          start={{
            supplierId: query.get("supplierId") ?? "",
            ...(needs.data && fromNeeds(needs.data, only, products.data && bookOf(products.data).parts)),
            ...(source.data && { supplierId: source.data.supplierId, paymentTerms: source.data.paymentTerms ?? "", ppnPercent: Number(source.data.ppnPercent), dpPercent: Number(source.data.dpPercent), lines: source.data.items.map((i): Line => ({ ...lineOf(i), id: undefined, soItemId: "", receivedQty: 0 })) }),
            ...(prId && (needs.data ? { prId } : requests.data?.filter((r) => r.id === prId).map(fromRequest)[0])),
          }}
        />
      )}
    </Loaded>
  );
}

interface Draft {
  supplierId: string;
  prId: string;
  soIds: string[];
  poDate: string;
  deliveryDate: string;
  paymentTerms: string;
  shipToAddress: string;
  ppnPercent: number;
  pphPercent: number;
  dpPercent: number;
  notes: string;
  lines: Line[];
}

interface SheetProps {
  record?: Order;
  stage?: PoStage;
  needs?: Need[];
  products?: Part[];
  requests?: PurchaseRequest[];
  start: Partial<Draft>;
}

function Sheet({ record, stage, needs: given, products, requests = [], start }: SheetProps) {
  const mayPay = useCanEdit(["finance"]);
  const mayReceive = useCanEdit(["warehouse"]);
  const flow = useFlow("PurchaseOrder", record?.id);
  const [needs, setNeeds] = useState(given ?? []);
  const form = useRecordForm<Draft, Order>({
    api: "/api/purchase-orders",
    list: "/supply-chain/purchase-orders",
    noun: "Purchase Order",
    record,
    make: (p) => ({
      supplierId: p?.supplierId ?? "",
      prId: p?.purchaseRequest?.id ?? "",
      soIds: [],
      poDate: isoDate(p?.poDate ?? new Date()),
      deliveryDate: p?.deliveryDate ? isoDate(p.deliveryDate) : "",
      paymentTerms: p?.paymentTerms ?? "",
      shipToAddress: p?.shipToAddress ?? "",
      ppnPercent: Number(p?.ppnPercent ?? 11),
      pphPercent: Number(p?.pphPercent ?? 0),
      dpPercent: Number(p?.dpPercent ?? 0),
      notes: p?.notes ?? "",
      lines: p?.items.length ? p.items.map(lineOf) : [blank()],
      ...(p ? {} : start),
    }),
    body: ({ lines, prId, soIds, ...d }) => ({
      ...d,
      prId: prId || null,
      ...(record ? {} : { soId: soIds[0] ?? null, soIds }),
      deliveryDate: d.deliveryDate || null,
      items: lines.map((l) => ({ ...l, productId: l.productId || null, soItemId: l.soItemId || null, brand: l.brand || null })),
    }),
    check: (d) => {
      if (!d.supplierId) return "Choose the vendor first.";
      const loose = d.lines.findIndex((l) => l.partNumber.trim() && !l.productId);
      return lineTrouble(d.lines, { part: true }) ?? (loose < 0 ? undefined : `Part number ${d.lines[loose].partNumber} on line ${loose + 1} is not registered. Choose one from the product list, or register the item first.`);
    },
  });
  const { draft, set, setError, bind, pick, num, act, step, busy } = form;
  const status = record?.status ?? "draft";
  const linked = record ? (record.sources.length ? record.sources.map((s) => s.salesOrder) : record.salesOrder ? [record.salesOrder] : []) : [];

  const sum = sumOf(draft.lines);
  const ppn = (sum * draft.ppnPercent) / 100;
  const total = sum + ppn;
  const down = (total * draft.dpPercent) / 100;

  const columns: LineColumn<Line>[] = [
    { label: "Part number", width: "200px", cell: (line, put) => <PartField value={line.partNumber} onChange={(sku, part, before) => put(withPart(line, sku, part, before))} /> },
    { ...NAME, cell: (line, put, i) => <div>{NAME.cell(line, put, i)}{status === "draft" && <PriceNotes line={line} put={put} self={record?.poNumber} onFail={setError} />}</div> },
    quantityColumn<Line>("Ordered"),
    ...(status === "draft" ? [] : [RECEIVED]),
    unitColumn<Line>(),
    priceColumn<Line>("Purchase price (Rp)"),
    amountColumn<Line>(),
  ];

  const chooseOrder = async (soId: string) => {
    set({ soIds: soId ? [soId] : [] });
    setNeeds([]);
    if (!soId) return;
    try {
      const found = await request<Need[]>(`/api/sales-orders/needs?ids=${soId}`);
      setNeeds(found);
      set(fromNeeds(found, [], products && bookOf(products).parts));
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  const chooseRequest = (prId: string) => {
    set({ prId });
    const r = requests.find((x) => x.id === prId);
    if (!r || record) return;
    if (r.salesOrder) void chooseOrder(r.salesOrder.id);
    else set(fromRequest(r));
  };

  const advance = (action: string, done: string) => step(`/api/purchase-orders/${record?.id}/advance`, { action }, done);
  const revise = async () => {
    const next = (record?.revisionNumber ?? 1) + 1;
    if (await ask({ title: `Raise to Rev. ${next}?`, text: "The revision number is printed on the PDF so the vendor knows which one is the latest. The PO contents stay as shown now.", confirm: `Make it Rev. ${next}` })) act({ revisionNumber: next }, `PO is now Rev. ${next}`);
  };
  const close = async () => {
    const yes = await ask({
      title: `Close ${record?.poNumber} without waiting for the goods?`,
      text: "Use this when the remaining goods will not be sent, or the PO is for services. The PO counts as received, stock does not change, and any pending draft receipt is deleted.",
      confirm: "Close PO",
    });
    if (yes) act({ status: "received" }, "PO closed");
  };
  const cancel = async () => {
    const arrived = record?.items.some((i) => Number(i.receivedQty) > 0);
    const yes = await ask({
      title: `Cancel ${record?.poNumber}?`,
      text: `Its items count as not purchased again on the Sales Order.${arrived ? " Goods already received stay in stock." : ""} Vendor bills already recorded are not cancelled.`,
      confirm: "Cancel PO",
      tone: "danger",
    });
    if (yes) act({ status: "cancelled" }, "PO cancelled");
  };

  const at = stage?.key ?? "";
  const next = stage && !["needs_approval", "awaiting_approval", "paid", "cancelled"].includes(at) ? stage.next : "";

  return (
    <RecordPage
      form={form}
      title={record?.poNumber ?? "New Purchase Order"}
      kind={record && record.revisionNumber > 1 ? `Purchase Order, Rev. ${record.revisionNumber}` : "Purchase Order"}
      listLabel="Purchase Orders"
      api="/api/purchase-orders"
      area={["purchasing"]}
      type="PurchaseOrder"
      files
      stages={record && stage && <PurchaseSteps status={status} stage={stage} />}
      notices={record ? (
        <>
          {status === "draft" && <FlowNotes state={flow} />}
          <Approval type="PurchaseOrder" id={record.id} passed={status !== "draft"} />
          {next && <p className="note" data-tone={stage?.tone === "amber" ? "warning" : "info"}><span><strong>Next:</strong> {next}.</span></p>}
        </>
      ) : <Coverage needs={needs} />}
      follow={record && stage && (
        <>
          {["awaiting_goods", "partial_received"].includes(at) && mayReceive && <Button asChild><Link href={stage.receiptId ? `/supply-chain/goods-receipts/${stage.receiptId}` : `/supply-chain/goods-receipts/new?poId=${record.id}`}>Receive goods</Link></Button>}
          {["dp_pending", "awaiting_payment"].includes(at) && mayPay && stage.payableId && <Button asChild><Link href={`/supply-chain/vendor-payments/new?billId=${stage.payableId}`}>Record payment</Link></Button>}
        </>
      )}
      actions={record && stage && (
        <>
          {stage.action === "send" && <Button type="button" disabled={!!busy} onClick={() => advance("send", "PO marked as sent to the vendor")}>Sent to vendor</Button>}
          {stage.action === "confirm" && <Button type="button" disabled={!!busy} onClick={() => advance("confirm", "Vendor confirmation recorded")}>Vendor confirmed</Button>}
          {stage.action === "dp_bill" && <Button type="button" disabled={!!busy} onClick={() => advance("dp_bill", "DP bill prepared")}>Prepare DP bill</Button>}
          {["needs_bill", "dp_awaiting_vendor_bill"].includes(at) && <Button asChild><a href="#tagihan">Record vendor bill</a></Button>}
        </>
      )}
      pdf={record && `/api/purchase-orders/${record.id}/pdf`}
      menu={record && [
        { label: "Duplicate PO", icon: Copy, href: `/supply-chain/purchase-orders/new?copy=${record.id}`, edits: true },
        ...(status === "cancelled"
          ? [{ label: "Reopen as draft", icon: RotateCcw, onSelect: () => act({ status: "draft" }, "PO returned to draft"), edits: true }]
          : [
              { label: "Create new revision", icon: FilePlus2, onSelect: revise, edits: true },
              ...(["sent", "confirmed"].includes(status) ? [{ label: "Return to draft", icon: RotateCcw, onSelect: () => act({ status: "draft" }, "PO returned to draft"), edits: true }] : []),
              ...(["sent", "confirmed", "partial_received"].includes(status) ? [{ label: "Close without waiting for goods", icon: PackageCheck, onSelect: close, edits: true }] : []),
              { label: "Cancel PO", icon: Ban, onSelect: cancel, edits: true },
            ]),
      ]}
      remove={record && { rule: REMOVAL.PurchaseOrder, row: record }}
      after={record && <VendorBills poId={record.id} open={!["draft", "cancelled"].includes(status)} />}
    >
      <Section fields>
        <Field label="Vendor" required><SupplierPicker {...pick("supplierId")} known={record?.supplier.name} /></Field>
        <Field label="PO date" required><Input {...bind("poDate")} type="date" /></Field>
        {record && linked.length > 0 && <Value label="For Sales Order">{linked.map((s, i) => <span key={s.id}>{i > 0 && ", "}<Link className="link" href={`/supply-chain/sales-orders/${s.id}`}>{s.soNumber}</Link></span>)}</Value>}
        {record?.purchaseRequest && status !== "draft" && <Value label="From request"><Link className="link" href={`/supply-chain/purchase-requests/${record.purchaseRequest.id}`}>{record.purchaseRequest.requestNumber}</Link></Value>}
        {!record && (needs.length > 1
          ? <Value label="For Sales Order" hint="The same items from several orders have been added up.">{needs.map((n) => n.soNumber).join(", ")}</Value>
          : <Field label="For Sales Order" hint="Items Warehouse asked for are copied automatically."><OrderPicker value={draft.soIds[0] ?? ""} onChange={(soId) => void chooseOrder(soId)} only={(o) => o.status !== "cancelled"} placeholder="Not tied to a sale" /></Field>)}
        <Field label="Requested arrival"><Input {...bind("deliveryDate")} type="date" /></Field>
        {(!record || (status === "draft" && linked.length === 0)) && requests.length > 0 && (
          <Field label="Purchase Request" hint="Requests from Warehouse that are not fully ordered yet.">
            <Picker
              value={draft.prId}
              onChange={chooseRequest}
              choices={requests.map((r) => ({ value: r.id, label: r.requestNumber, note: [r.salesOrder?.soNumber ?? r.requestedBy, `${counted(r.items.length, "item")}`].filter(Boolean).join(", ") }))}
              placeholder="Choose a request, or leave empty"
            />
          </Field>
        )}
        <Field label="Payment terms"><TermsField value={draft.paymentTerms} onChange={(paymentTerms) => set({ paymentTerms })} /></Field>
      </Section>
      <Section title="Items to buy">
        <Lines label="Items to buy" lines={draft.lines} onChange={(lines) => set({ lines })} columns={columns} blank={blank} fixed={(l) => l.receivedQty > 0} addLabel="Add item" />
        <Totals rows={[["Subtotal", sum], [`PPN ${jumlah(draft.ppnPercent)}%`, ppn]]} grand={["PO total", total]} />
        {draft.dpPercent > 0 && <Totals rows={[[`Down payment ${jumlah(draft.dpPercent)}%`, down]]} grand={["Balance after down payment", total - down]} />}
      </Section>
      <Section title="Tax, down payment, and delivery" fields>
        <Field label="PPN (%)"><NumberInput {...num("ppnPercent")} max={100} /></Field>
        <Field label="Down payment / DP (%)" hint="Fill this in if the vendor asks for a DP before processing. 0 means no DP."><NumberInput {...num("dpPercent")} max={100} /></Field>
        <Field label="PPh (%)" hint={draft.pphPercent > 0 ? `Printed on the PDF as a note, estimated at ${rupiah((sum * draft.pphPercent) / 100)}. The PO total does not go down.` : "Only a note on the PDF. The PO total does not go down."}><NumberInput {...num("pphPercent")} max={100} /></Field>
        <Field label="Delivery address" hint="Leave empty to use the company address."><Textarea {...bind("shipToAddress")} rows={2} /></Field>
        <Field label="Notes for the vendor" wide><Textarea {...bind("notes")} rows={2} /></Field>
      </Section>
    </RecordPage>
  );
}

const NAME = nameColumn<Line>({ key: "brand", label: "Brand" }, { key: "notes", label: "Note" });
const RECEIVED: LineColumn<Line> = {
  label: "Received",
  width: "80px",
  num: true,
  cell: (line) => <span className="cell block" data-short={line.receivedQty < line.quantity ? "" : undefined}>{jumlah(line.receivedQty)}</span>,
};

/** What was paid last time, and how this price compares with the product's own. */
function PriceNotes({ line, put, self, onFail }: { line: Line; put: (patch: Partial<Line>) => void; self?: string; onFail: (text: string) => void }) {
  const history = useChoices<Bought>("/api/purchase-orders/item-history");
  const products = useChoices<Part>("/api/products");
  const [busy, setBusy] = useState(false);
  const product = products.data && bookOf(products.data).parts.get(normPart(line.partNumber));
  if (!product) return null;
  const last = history.data?.find((h) => h.productId === product.id && h.poNumber !== self);
  const standard = priceOf(product);
  const reprice = (unitPrice: number) => put({ unitPrice, subtotal: times(line.quantity, unitPrice) });

  const newCode = async () => {
    setBusy(true);
    try {
      const { product: made, reused } = await send<{ product: Part; reused: boolean }>(`/api/products/${product.id}/price-variant`, "POST", { price: line.unitPrice });
      await renewChoices();
      put({ partNumber: made.sku, productId: made.id });
      toast.success(reused ? `This price already has the code ${made.sku}` : `New code ${made.sku} created for this price`);
    } catch (reason) {
      onFail((reason as Error).message);
    }
    setBusy(false);
  };

  return (
    <>
      {last && last.lastPrice !== line.unitPrice && (
        <p className="part-hint" data-tone="info">Last {rupiah(last.lastPrice)} of {last.supplierName}, {tanggal(last.poDate)}. <button type="button" onClick={() => reprice(last.lastPrice)}>Use this price</button></p>
      )}
      {line.unitPrice > 0 && standard > 0 && line.unitPrice !== standard && (
        <p className="part-hint">Differs from the price {product.sku} ({rupiah(standard)}). <button type="button" disabled={busy} onClick={() => void newCode()}>{busy ? "Saving…" : "Save as a new code"}</button></p>
      )}
    </>
  );
}

/** Which goods of the chosen sales orders already have a vendor. */
function Coverage({ needs }: { needs: Need[] }) {
  const items = needs.flatMap((n) => n.items);
  const covered = items.filter((i) => i.outstandingQty <= 0);
  if (!covered.length) return null;
  const names = needs.map((n) => n.soNumber).join(", ");
  return (
    <div className="note" data-tone={covered.length === items.length ? "warning" : "info"}>
      <div>
        <p>{covered.length === items.length ? `All items of ${names} have been purchased.` : `${items.length - covered.length} of ${counted(items.length, "item")} from ${names} still to buy. Delete the lines you will order from another vendor; those items stay in the procurement queue.`}</p>
        <ul className="note-list">{covered.map((i) => <li key={i.id}>{i.description}: {i.orders.map((o) => `${o.poNumber} (${o.supplierName})`).join(", ")}</li>)}</ul>
      </div>
    </div>
  );
}
