"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Ban, RotateCcw } from "lucide-react";
import { useCanEdit, useCanView, usePermissions } from "@/components/permissions";
import { OrderPicker, ProjectPicker } from "@/components/pickers";
import { Field, Lines, Loaded, RecordPage, Section, Value, type LineColumn } from "@/components/record";
import { goodsOf, lineTrouble, nameColumn, newGoods, quantityColumn, renames, unitColumn, type Goods } from "@/components/record/goods";
import { bookOf, PartField, type Part } from "@/components/record/part-field";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { isoDate } from "@/lib/format";
import { normPart } from "@/lib/part-match";
import { request, useChoices, useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import type { LineStock } from "@/lib/stock-check";
import { useRecordForm } from "@/lib/use-record-form";

interface Request {
  id: string;
  companyId: string;
  requestNumber: string;
  requestDate: string;
  requiredDate: string | null;
  requestedBy: string | null;
  department: string | null;
  projectId: string | null;
  project: { projectName: string } | null;
  soId: string | null;
  salesOrder: { id: string; soNumber: string; customer: { name: string } } | null;
  status: string;
  notes: string | null;
  items: { productId: string | null; partNumber: string | null; soItemId: string | null; description: string; quantity: string; unit: string | null; estimatedPrice: string; notes: string | null }[];
  purchaseOrders: { id: string; poNumber: string }[];
}

interface Bom {
  projectId: string;
  title: string;
  items: { productId: string; quantity: string; unitPrice: string; notes: string | null; product: { sku: string; name: string }; unit: { code: string } }[];
}

interface OrderStock {
  applies: boolean;
  lines: LineStock[];
}

interface StockRow {
  quantity: string;
  minimumStock: string;
  product: { id: string; sku: string; name: string; unit: { code: string } };
}

interface Line extends Goods {
  productId: string;
  soItemId: string;
  /** Carried along from a BOM; Purchasing sees the vendor's price, Warehouse does not need one. */
  estimatedPrice: number;
  notes: string;
}

const blank = (): Line => ({ ...newGoods, productId: "", soItemId: "", estimatedPrice: 0, notes: "" });

const columns: LineColumn<Line>[] = [
  {
    label: "Part number",
    width: "200px",
    cell: (line, put) => <PartField value={line.partNumber} onChange={(partNumber, part, before) => put({ partNumber, productId: part?.id ?? "", ...(part && renames(line.description, before) ? { description: part.name, unit: part.unit?.code ?? line.unit } : {}) })} />,
  },
  nameColumn<Line>({ key: "notes", label: "Note" }),
  quantityColumn<Line>(),
  unitColumn<Line>(),
];

/** What the stock check found missing for an order, as request lines. */
function fromOrder(stock: OrderStock | undefined, parts?: Map<string, Part>) {
  const rows = (stock?.lines ?? []).filter((l) => l.short > 0).map((l): Line => ({
    ...blank(),
    ...goodsOf({ ...l, quantity: l.short }),
    productId: parts?.get(normPart(l.partNumber ?? ""))?.id ?? "",
    soItemId: l.id,
  }));
  return rows.length ? rows : [blank()];
}

/** Enough of each low item to bring it back above its minimum. */
function fromMinimum(rows: StockRow[]) {
  const low = rows.filter((s) => Number(s.minimumStock) > 0 && Number(s.quantity) <= Number(s.minimumStock));
  return low.map((s): Line => ({ ...blank(), partNumber: s.product.sku, productId: s.product.id, description: s.product.name, unit: s.product.unit.code, quantity: Math.max(1, Number(s.minimumStock) * 2 - Number(s.quantity)) }));
}

export function PurchaseRequestForm({ id }: { id?: string }) {
  const query = useSearchParams();
  const bomId = id ? null : query.get("bomId");
  const soId = id ? null : query.get("soId");
  const restock = !id && query.has("restock");
  const record = useRecords<Request>(id ? `/api/purchase-requests/${id}` : null);
  const bom = useRecords<Bom>(bomId ? `/api/boms/${bomId}` : null);
  const stock = useRecords<OrderStock>(soId ? `/api/sales-orders/${soId}/stock` : null);
  const shelves = useRecords<StockRow[]>(restock ? "/api/stock" : null);
  const products = useChoices<Part>(id ? null : "/api/products");
  return (
    <Loaded of={[record, bom, stock, shelves, ...(soId ? [products] : [])]}>
      {() => <Sheet record={record.data} bom={bom.data} soId={soId ?? ""} stock={stock.data} low={shelves.data && fromMinimum(shelves.data)} products={products.data} />}
    </Loaded>
  );
}

interface SheetProps {
  record?: Request;
  bom?: Bom;
  soId: string;
  stock?: OrderStock;
  low?: Line[];
  products?: Part[];
}

function Sheet({ record, bom, soId, stock, low, products }: SheetProps) {
  const { me } = usePermissions();
  const seesProjects = useCanView(["operational"]);
  const mayBuy = useCanEdit(["purchasing"]);
  const parts = products && bookOf(products).parts;
  const form = useRecordForm({
    api: "/api/purchase-requests",
    list: "/supply-chain/purchase-requests",
    noun: "Purchase request",
    record,
    make: (r) => ({
      soId: r?.soId ?? soId,
      requestDate: isoDate(r?.requestDate ?? new Date()),
      requiredDate: r?.requiredDate ? isoDate(r.requiredDate) : "",
      requestedBy: r ? r.requestedBy ?? "" : me?.name ?? "",
      department: r?.department ?? (soId || low ? "Warehouse" : ""),
      projectId: r?.projectId ?? bom?.projectId ?? "",
      notes: r?.notes ?? (bom ? `Materials from BOM ${bom.title}` : low ? "Restock items at or below their minimum level" : ""),
      lines: r?.items.length ? r.items.map((i): Line => ({ ...goodsOf(i), productId: i.productId ?? "", soItemId: i.soItemId ?? "", estimatedPrice: Number(i.estimatedPrice), notes: i.notes ?? "" }))
        : bom ? bom.items.map((i): Line => ({ ...goodsOf({ partNumber: i.product.sku, description: i.product.name, unit: i.unit.code, quantity: i.quantity }), productId: i.productId, soItemId: "", estimatedPrice: Number(i.unitPrice), notes: i.notes ?? "" }))
        : stock ? fromOrder(stock, parts)
        : low?.length ? low
        : [blank()],
    }),
    body: ({ lines, soId, ...d }) => ({
      ...d,
      ...(record ? {} : { soId: soId || null, submit: true }),
      requiredDate: d.requiredDate || null,
      projectId: d.projectId || null,
      items: lines.map((l) => ({ ...l, productId: l.productId || null, soItemId: l.soItemId || null })),
    }),
    check: (d) => lineTrouble(d.lines),
  });
  const { draft, set, setError, bind, pick, act, busy } = form;
  const status = record?.status ?? "draft";
  const orders = record?.purchaseOrders ?? [];
  const sent = status === "approved" || status === "converted_to_po";

  const chooseOrder = async (next: string) => {
    set({ soId: next });
    if (!next) return;
    try {
      set({ lines: fromOrder(await request<OrderStock>(`/api/sales-orders/${next}/stock`), parts) });
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  const locked = orders.length ? `Purchasing made ${orders.map((p) => p.poNumber).join(", ")} from this request, so its contents can no longer be changed. Edit the PO instead.`
    : sent ? "This request is with Purchasing. Return it to draft to change the items."
    : undefined;

  return (
    <RecordPage
      form={form}
      title={record?.requestNumber ?? "New Purchase Request"}
      kind="Purchase Request"
      listLabel="Purchase Requests"
      api="/api/purchase-requests"
      area={["warehouse"]}
      type="PurchaseRequest"
      files
      locked={locked}
      status={{ kind: "PurchaseRequest", value: status }}
      notices={!record && <p className="note" data-tone="info">Saving sends this request to Purchasing.</p>}
      actions={record && ["draft", "rejected", "pending_approval"].includes(status) && <Button type="button" disabled={!!busy} onClick={() => act({ status: "approved" }, "Request sent to Purchasing")}>Send to Purchasing</Button>}
      follow={record && status === "approved" && mayBuy && <Button asChild><Link href={`/supply-chain/purchase-orders/new?prId=${record.id}${record.soId ? `&soId=${record.soId}` : ""}`}>Create PO</Link></Button>}
      menu={record && !orders.length ? [
        ...(status !== "draft" ? [{ label: "Return to draft", icon: RotateCcw, onSelect: () => act({ status: "draft" }, "Request returned to draft"), edits: true }] : []),
        ...(status !== "cancelled" ? [{ label: "Cancel request", icon: Ban, onSelect: () => act({ status: "cancelled" }, "Request cancelled"), edits: true }] : []),
      ] : undefined}
      remove={record && { rule: REMOVAL.PurchaseRequest, row: record }}
    >
      <Section fields>
        {record
          ? record.salesOrder && <Value label="For Sales Order"><Link className="link" href={`/supply-chain/sales-orders/${record.salesOrder.id}`}>{record.salesOrder.soNumber}</Link>, {record.salesOrder.customer.name}</Value>
          : <Field label="For Sales Order" hint="Items the stock check found missing are copied automatically."><OrderPicker value={draft.soId} onChange={(next) => void chooseOrder(next)} only={(o) => o.status !== "cancelled" && o.status !== "draft"} placeholder="Not tied to a sale" /></Field>}
        <Field label="Requested by"><Input {...bind("requestedBy")} autoComplete="off" /></Field>
        <Field label="Request date" required><Input {...bind("requestDate")} type="date" /></Field>
        <Field label="Needed by"><Input {...bind("requiredDate")} type="date" /></Field>
        <Field label="Department"><Input {...bind("department")} placeholder="Workshop" /></Field>
        {seesProjects
          ? <Field label="For project"><ProjectPicker {...pick("projectId")} known={record?.project?.projectName} placeholder="Not tied to a project" /></Field>
          : record?.project && <Value label="For project">{record.project.projectName}</Value>}
      </Section>
      <Section title="Items needed">
        <Lines label="Items needed" lines={draft.lines} onChange={(lines) => set({ lines })} columns={columns} blank={blank} addLabel="Add item" />
      </Section>
      <Section title="Reason and notes"><Textarea {...bind("notes")} rows={2} aria-label="Reason and notes" /></Section>
    </RecordPage>
  );
}
