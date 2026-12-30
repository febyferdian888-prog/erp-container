"use client";

import { useState } from "react";
import Link from "next/link";
import { Ban } from "lucide-react";
import { CustomerPicker } from "@/components/pickers";
import { Field, Lines, Loaded, RecordPage, Section, type LineColumn } from "@/components/record";
import { goodsOf, nameColumn, newGoods, partColumn, quantityColumn, unitColumn, type Goods } from "@/components/record/goods";
import { bookOf, type Part } from "@/components/record/part-field";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { counted, isoDate, jumlah, rupiah } from "@/lib/format";
import { normPart } from "@/lib/part-match";
import { send, useChoices, useRecords } from "@/lib/records";
import { toast } from "@/lib/toast";
import { REMOVAL } from "@/lib/removal";
import { useRecordForm } from "@/lib/use-record-form";

interface Rfq {
  id: string;
  companyId: string;
  number: string;
  customerId: string;
  customer: { name: string };
  title: string | null;
  description: string | null;
  requestDate: string;
  targetDate: string | null;
  status: string;
  notes: string | null;
  items: { id: string; partNumber: string | null; description: string; quantity: string; unit: string | null; notes: string | null }[];
  quotations: { id: string; number: string }[];
}

interface Line extends Goods {
  id?: string;
  notes: string;
}

interface Sourcing {
  inquiries: { id: string; number: string; status: string }[];
  items: { rfqItemId: string; chosen: boolean; vendor: string | null; unitPrice: number | null; leadTimeDays: number | null }[];
}

type Shelf = Record<string, { onHand: number | null; free: number | null; service: boolean }>;

const blank = (): Line => ({ ...newGoods, notes: "" });

export function RfqForm({ id }: { id?: string }) {
  const record = useRecords<Rfq>(id ? `/api/rfqs/${id}` : null);
  return <Loaded of={[record]}>{() => <Sheet record={record.data} />}</Loaded>;
}

function Sheet({ record }: { record?: Rfq }) {
  const form = useRecordForm({
    api: "/api/rfqs",
    list: "/sales/rfq",
    noun: "RFQ",
    record,
    make: (r) => ({
      customerId: r?.customerId ?? "",
      title: r?.title ?? "",
      description: r?.description ?? "",
      requestDate: isoDate(r?.requestDate ?? new Date()),
      targetDate: r?.targetDate ? isoDate(r.targetDate) : "",
      status: r?.status ?? "draft",
      notes: r?.notes ?? "",
      lines: r?.items.length ? r.items.map((i): Line => ({ ...goodsOf(i), id: i.id, notes: i.notes ?? "" })) : [blank()],
    }),
    body: ({ lines, ...d }) => ({ ...d, targetDate: d.targetDate || null, items: lines.filter((l) => l.description.trim()) }),
    check: (d) => {
      const bad = d.lines.findIndex((l) => l.description.trim() && !(l.quantity > 0));
      return bad < 0 ? undefined : `Enter the quantity on line ${bad + 1}.`;
    },
  });
  const { draft, set, setError, bind, pick, act, busy, dirty } = form;
  const [asking, setAsking] = useState(false);
  const products = useChoices<Part>("/api/products");
  const book = products.data && bookOf(products.data).parts;
  // Only registered parts can be looked up, so half-typed numbers are left out.
  const parts = [...new Set(draft.lines.map((l) => l.partNumber.trim()).filter((p) => p && book?.has(normPart(p))))];
  const shelf = useRecords<Shelf>(parts.length ? `/api/stock/check?${parts.map((p) => `part=${encodeURIComponent(p)}`).join("&")}` : null).data;
  const sourcing = useRecords<Sourcing>(record ? `/api/rfqs/${record.id}/sourcing` : null).data;
  const inStock = (l: Line) => { const s = shelf?.[l.partNumber.trim().toUpperCase()]; return !!s && (s.service || (s.free ?? 0) >= l.quantity); };
  const typed = draft.lines.filter((l) => l.description.trim());
  const missing = typed.filter((l) => !inStock(l) && !sourcing?.items.some((s) => s.rfqItemId === l.id));

  const askPurchasing = async () => {
    setAsking(true);
    try {
      const made = await send<{ number: string; itemCount: number }>(`/api/rfqs/${record!.id}/sourcing`, "POST", {});
      toast.success(`${counted(made.itemCount, "item")} sent to Purchasing as ${made.number}`);
    } catch (reason) {
      setError((reason as Error).message);
    }
    setAsking(false);
  };

  const columns: LineColumn<Line>[] = [
    partColumn<Line>(),
    nameColumn<Line>({ key: "notes", label: "Note" }),
    quantityColumn<Line>(),
    unitColumn<Line>(),
    {
      label: "Stock and vendor price",
      width: "220px",
      cell: (l) => {
        const s = shelf?.[l.partNumber.trim().toUpperCase()];
        const price = sourcing?.items.find((x) => x.rfqItemId === l.id);
        return (
          <div className="cell">
            <p>{!l.description.trim() ? "" : s?.service ? "Service, no stock needed" : s?.free ? `${jumlah(s.free)} ${l.unit} available` : "Not in stock"}</p>
            {price && <p className="text-ink-2">{price.unitPrice === null ? "Purchasing is asking vendors" : `${rupiah(price.unitPrice)}, ${price.vendor}${price.leadTimeDays ? `, ${counted(price.leadTimeDays, "day")}` : ""}`}</p>}
          </div>
        );
      },
    },
  ];
  const status = record?.status ?? "draft";
  const open = status !== "closed" && status !== "cancelled";

  return (
    <RecordPage
      form={form}
      title={record?.number ?? "New RFQ"}
      kind="Request for quotation from a customer"
      listLabel="RFQs"
      api="/api/rfqs"
      area={["sales"]}
      type="RFQ"
      files
      status={{ kind: "RFQ", value: status, onMove: record && ((to) => act({ status: to }, "RFQ stage updated")) }}
      actions={record && open && (
        <>
        {missing.length > 0 && <Button type="button" variant="outline" disabled={!!busy || asking || dirty} title={dirty ? "Save the RFQ first" : undefined} onClick={() => void askPurchasing()}>{asking ? "Sending…" : "Ask Purchasing for prices"}</Button>}
        <Button asChild variant={record.quotations.length ? "outline" : "default"} disabled={!!busy}><Link href={`/sales/quotations/new?rfqId=${record.id}`}>{record.quotations.length ? "Create another quotation" : "Create quotation"}</Link></Button>
        </>
      )}
      menu={record && status !== "cancelled" ? [{ label: "Cancel RFQ", icon: Ban, onSelect: () => act({ status: "cancelled" }, "RFQ cancelled"), edits: true }] : []}
      remove={record && { rule: REMOVAL.RFQ, row: record }}
    >
      <Section fields>
        <Field label="Customer" required><CustomerPicker {...pick("customerId")} known={record?.customer.name} /></Field>
        <Field label="Request date" required><Input {...bind("requestDate")} type="date" /></Field>
        <Field label="Subject"><Input {...bind("title")} placeholder="Genset spare parts, office container rental" /></Field>
        <Field label="Answer by"><Input {...bind("targetDate")} type="date" /></Field>
        <Field label="Request" wide><Textarea {...bind("description")} rows={3} placeholder="Copy the customer's request here" /></Field>
      </Section>
      <Section title="Items requested" note={sourcing?.inquiries.length ? `Vendor prices come from ${sourcing.inquiries.map((i) => i.number).join(", ")}. They are shown again on the quotation.` : "Copied to the quotation. Items that are not in stock can go to Purchasing for vendor prices."}>
        <Lines label="Items requested" lines={draft.lines} onChange={(lines) => set({ lines })} columns={columns} blank={blank} addLabel="Add item" />
      </Section>
      <Section title="Internal notes"><Textarea {...bind("notes")} rows={2} aria-label="Internal notes" /></Section>
    </RecordPage>
  );
}
