"use client";

import Link from "next/link";
import { Ban } from "lucide-react";
import { CustomerPicker } from "@/components/pickers";
import { Field, Loaded, RecordPage, Section } from "@/components/record";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { isoDate, jumlah } from "@/lib/format";
import { useRecords } from "@/lib/records";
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
  items: { id: string; description: string; quantity: string; unit: string | null; notes: string | null }[];
  quotations: { id: string; number: string }[];
}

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
    }),
    body: (d) => ({ ...d, targetDate: d.targetDate || null }),
  });
  const { bind, pick, act, busy } = form;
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
        <Button asChild variant={record.quotations.length ? "outline" : "default"} disabled={!!busy}><Link href={`/sales/quotations/new?rfqId=${record.id}`}>{record.quotations.length ? "Create another quotation" : "Create quotation"}</Link></Button>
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
      {!!record?.items.length && (
        <Section title="Items requested" note="Filled in for you when you create a quotation from this RFQ.">
          <div className="lines-wrap">
            <table className="lines">
              <thead><tr><th scope="col">Item name</th><th scope="col" className="num">Quantity</th><th scope="col">Unit</th><th scope="col">Note</th></tr></thead>
              <tbody>
                {record.items.map((item) => (
                  <tr key={item.id}>
                    <td className="full"><p className="cell">{item.description}</p></td>
                    <td className="num" data-label="Quantity"><p className="cell">{jumlah(item.quantity)}</p></td>
                    <td data-label="Unit"><p className="cell">{item.unit}</p></td>
                    <td data-label="Note"><p className="cell text-ink-2">{item.notes}</p></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
      <Section title="Internal notes"><Textarea {...bind("notes")} rows={2} aria-label="Internal notes" /></Section>
    </RecordPage>
  );
}
