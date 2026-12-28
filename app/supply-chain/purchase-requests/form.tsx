"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Ban, RotateCcw } from "lucide-react";
import { useCanView, usePermissions } from "@/components/permissions";
import { ProjectPicker } from "@/components/pickers";
import { Field, Lines, Loaded, RecordPage, Section, Totals, Value, type LineColumn } from "@/components/record";
import { amountColumn, lineTrouble, nameColumn, newPriced, priceColumn, pricedOf, quantityColumn, renames, sumOf, times, unitColumn, type PricedGoods } from "@/components/record/goods";
import { PartField, type Part } from "@/components/record/part-field";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { ask } from "@/lib/dialog";
import { isoDate } from "@/lib/format";
import { useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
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
  status: string;
  notes: string | null;
  items: { productId: string | null; partNumber: string | null; description: string; quantity: string; unit: string | null; estimatedPrice: string; notes: string | null }[];
  purchaseOrders: { id: string; poNumber: string }[];
}

interface Bom {
  projectId: string;
  title: string;
  items: { productId: string; quantity: string; unitPrice: string; notes: string | null; product: { sku: string; name: string }; unit: { code: string } }[];
}

interface Line extends PricedGoods {
  productId: string;
  notes: string;
}

const blank = (): Line => ({ ...newPriced, productId: "", notes: "" });

/** A price the user typed is kept; an empty one follows the part. */
function withPart(line: Line, partNumber: string, part?: Part, before?: Part): Partial<Line> {
  if (!part) return { partNumber, productId: "" };
  const unitPrice = line.unitPrice || Number(part.standardPrice ?? 0);
  return { partNumber, productId: part.id, unitPrice, subtotal: times(line.quantity, unitPrice), ...(renames(line.description, before) ? { description: part.name, unit: part.unit?.code ?? line.unit } : {}) };
}

const columns: LineColumn<Line>[] = [
  { label: "Part number", width: "200px", cell: (line, put) => <PartField value={line.partNumber} onChange={(sku, part, before) => put(withPart(line, sku, part, before))} /> },
  nameColumn<Line>({ key: "notes", label: "Note" }),
  quantityColumn<Line>(),
  unitColumn<Line>(),
  priceColumn<Line>("Estimated price (Rp)"),
  amountColumn<Line>(),
];

export function PurchaseRequestForm({ id }: { id?: string }) {
  const bomId = useSearchParams().get("bomId");
  const record = useRecords<Request>(id ? `/api/purchase-requests/${id}` : null);
  const bom = useRecords<Bom>(!id && bomId ? `/api/boms/${bomId}` : null);
  return <Loaded of={[record, bom]}>{() => <Sheet record={record.data} bom={bom.data} />}</Loaded>;
}

function Sheet({ record, bom }: { record?: Request; bom?: Bom }) {
  const { me } = usePermissions();
  const seesProjects = useCanView(["operational"]);
  const form = useRecordForm({
    api: "/api/purchase-requests",
    list: "/supply-chain/purchase-requests",
    noun: "Purchase request",
    record,
    make: (r) => ({
      requestDate: isoDate(r?.requestDate ?? new Date()),
      requiredDate: r?.requiredDate ? isoDate(r.requiredDate) : "",
      requestedBy: r ? r.requestedBy ?? "" : me?.name ?? "",
      department: r?.department ?? "",
      projectId: r?.projectId ?? bom?.projectId ?? "",
      notes: r?.notes ?? (bom ? `Materials from BOM ${bom.title}` : ""),
      lines: r?.items.length ? r.items.map((i): Line => ({ ...pricedOf({ ...i, unitPrice: i.estimatedPrice }), productId: i.productId ?? "", notes: i.notes ?? "" }))
        : bom ? bom.items.map((i): Line => ({ ...pricedOf({ partNumber: i.product.sku, description: i.product.name, unit: i.unit.code, quantity: i.quantity, unitPrice: i.unitPrice }), productId: i.productId, notes: i.notes ?? "" }))
        : [blank()],
    }),
    body: ({ lines, ...d }) => ({
      ...d,
      requiredDate: d.requiredDate || null,
      projectId: d.projectId || null,
      items: lines.map((l) => ({ productId: l.productId || null, description: l.description, quantity: l.quantity, unit: l.unit, estimatedPrice: l.unitPrice, notes: l.notes })),
    }),
    check: (d) => lineTrouble(d.lines),
  });
  const { draft, set, bind, pick, act, busy } = form;
  const status = record?.status ?? "draft";
  const orders = record?.purchaseOrders ?? [];

  const reject = async () => {
    if (await ask({ title: `Reject ${record?.requestNumber}?`, text: "The requester can still edit this request and submit it again.", confirm: "Reject request", tone: "danger" })) act({ status: "rejected" }, "Request rejected");
  };

  return (
    <RecordPage
      form={form}
      title={record?.requestNumber ?? "New purchase request"}
      kind="Purchase Request"
      listLabel="Purchase Requests"
      api="/api/purchase-requests"
      area={["purchasing"]}
      type="PurchaseRequest"
      files
      locked={status === "converted_to_po" ? `This request has become ${orders.map((p) => p.poNumber).join(", ") || "PO"}, so its contents can no longer be changed. Edit the PO instead.` : undefined}
      status={{ kind: "PurchaseRequest", value: status }}
      actions={record && (
        <>
          {(status === "draft" || status === "rejected") && <Button type="button" disabled={!!busy} onClick={() => act({ status: "pending_approval" }, "Request submitted")}>{status === "rejected" ? "Submit again" : "Request approval"}</Button>}
          {status === "pending_approval" && <Button type="button" disabled={!!busy} onClick={() => act({ status: "approved" }, "Request approved")}>Approve</Button>}
          {status === "pending_approval" && <Button type="button" variant="outline" disabled={!!busy} onClick={reject}>Reject</Button>}
          {status === "approved" && <Button asChild><Link href={`/supply-chain/purchase-orders/new?prId=${record.id}`}>Create PO</Link></Button>}
        </>
      )}
      menu={record && [
        ...(["pending_approval", "approved", "rejected", "cancelled"].includes(status) ? [{ label: "Return to draft", icon: RotateCcw, onSelect: () => act({ status: "draft" }, "Request returned to draft"), edits: true }] : []),
        ...(status !== "cancelled" ? [{ label: "Cancel request", icon: Ban, onSelect: () => act({ status: "cancelled" }, "Request cancelled"), edits: true }] : []),
      ]}
      remove={record && { rule: REMOVAL.PurchaseRequest, row: record }}
    >
      <Section fields>
        <Field label="Requested by"><Input {...bind("requestedBy")} autoComplete="off" /></Field>
        <Field label="Request date" required><Input {...bind("requestDate")} type="date" /></Field>
        <Field label="Department"><Input {...bind("department")} placeholder="Workshop" /></Field>
        <Field label="Needed by"><Input {...bind("requiredDate")} type="date" /></Field>
        {seesProjects
          ? <Field label="For project"><ProjectPicker {...pick("projectId")} known={record?.project?.projectName} placeholder="Not tied to a project" /></Field>
          : record?.project && <Value label="For project">{record.project.projectName}</Value>}
      </Section>
      <Section title="Items needed">
        <Lines label="Items needed" lines={draft.lines} onChange={(lines) => set({ lines })} columns={columns} blank={blank} addLabel="Add item" />
        <Totals rows={[]} grand={["Estimated total", sumOf(draft.lines)]} />
      </Section>
      <Section title="Reason and notes"><Textarea {...bind("notes")} rows={2} aria-label="Reason and notes" /></Section>
    </RecordPage>
  );
}
