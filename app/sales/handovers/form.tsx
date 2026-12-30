"use client";

import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Ban, RotateCcw } from "lucide-react";
import { useCanEdit } from "@/components/permissions";
import { OrderPicker } from "@/components/pickers";
import { Field, Loaded, RecordPage, Section, Value } from "@/components/record";
import { SignOff } from "@/components/record/flow";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { ask } from "@/lib/dialog";
import { isoDate, jumlah, tanggal } from "@/lib/format";
import { request, send, useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { useRecordForm } from "@/lib/use-record-form";

interface Order {
  id: string;
  soNumber: string;
  poNumber: string;
  poDate: string;
  billing: string;
  spmkNumber: string | null;
  spmkDate: string | null;
  customer: { name: string; city?: string | null };
}

interface Handover {
  id: string;
  companyId: string;
  soId: string;
  number: string;
  handoverDate: string;
  place: string;
  works: string;
  handedByName: string | null;
  handedByTitle: string | null;
  receivedByName: string | null;
  receivedByTitle: string | null;
  receivedAt: string | null;
  status: string;
  notes: string | null;
  salesOrder: Order;
}

type NewOrder = Order & { items: { description: string; quantity: string; unit: string | null }[] };

const fromOrder = (o: NewOrder) => ({
  soId: o.id,
  place: o.customer.city ?? "",
  works: o.items.map((i) => (Number(i.quantity) === 1 ? i.description : `${i.description}, ${jumlah(i.quantity)} ${i.unit ?? ""}`.trim())).join("\n"),
});

export function HandoverForm({ id }: { id?: string }) {
  const soId = useSearchParams().get("soId");
  const record = useRecords<Handover>(id ? `/api/handovers/${id}` : null);
  const order = useRecords<NewOrder>(!id && soId ? `/api/sales-orders/${soId}` : null);
  return <Loaded of={[record, order]}>{() => <Sheet record={record.data} opened={order.data} />}</Loaded>;
}

function Sheet({ record, opened }: { record?: Handover; opened?: NewOrder }) {
  const mayBill = useCanEdit(["sales", "finance"]);
  const form = useRecordForm({
    api: "/api/handovers",
    list: "/sales/handovers",
    noun: "BASTP",
    record,
    make: (h) => ({
      soId: h?.soId ?? "",
      number: h?.number ?? "",
      handoverDate: isoDate(h?.handoverDate ?? new Date()),
      place: h?.place ?? "",
      works: h?.works ?? "",
      handedByName: h?.handedByName ?? "",
      handedByTitle: h?.handedByTitle ?? "",
      receivedByName: h?.receivedByName ?? "",
      receivedByTitle: h?.receivedByTitle ?? "",
      notes: h?.notes ?? "",
      ...(!h && opened && fromOrder(opened)),
    }),
    body: (d) => d,
    check: (d) => (d.soId ? undefined : "Choose the Sales Order this work belongs to."),
  });
  const { draft, set, setError, bind, step } = form;
  const status = record?.status ?? "draft";
  const fixed = status !== "draft";
  const signed = status === "signed";
  const move = (to: string, done: string) => step(`/api/handovers/${record!.id}/move`, { to }, done);

  const chooseOrder = async (soId: string) => {
    set({ soId });
    if (!soId) return;
    try {
      set(fromOrder(await request<NewOrder>(`/api/sales-orders/${soId}`)));
    } catch (reason) {
      setError((reason as Error).message);
    }
  };
  const cancel = async () => {
    const yes = await ask({
      title: `Cancel BASTP ${record?.number}?`,
      text: "The order waits for a new BASTP before it can be invoiced. This number is not used again.",
      confirm: "Cancel BASTP",
      tone: "danger",
    });
    if (yes) move("cancelled", "BASTP cancelled");
  };

  return (
    <RecordPage
      form={form}
      title={record?.number ?? "New BASTP"}
      kind={record ? `BASTP for ${record.salesOrder.soNumber}` : "BASTP, handover of finished work"}
      listLabel="BASTP"
      api="/api/handovers"
      area={["sales", "operational"]}
      type="WorkHandover"
      files
      status={{ kind: "WorkHandover", value: status }}
      follow={record && signed && mayBill && record.salesOrder.billing !== "cbd" && <Button asChild><Link href={`/finance/invoices/new?soId=${record.soId}`}>Create invoice</Link></Button>}
      after={record && status !== "cancelled" && (
        <SignOff
          key={status}
          title="Signed by the customer"
          note="Enter the name and date from the signed BASTP, then attach the scan. The order can be invoiced after this."
          area={["sales", "operational"]}
          nameLabel="Signed by"
          dateLabel="Date signed"
          confirm="Record signature"
          signed={signed ? { name: record.receivedByName, date: record.receivedAt } : null}
          signedText="Work accepted by"
          onSign={(receivedByName, receivedAt) => send(`/api/handovers/${record.id}/move`, "POST", { to: "signed", receivedByName, receivedAt })}
          done="Customer signature recorded"
          onUndo={() => send(`/api/handovers/${record.id}/move`, "POST", { to: "draft" })}
        />
      )}
      pdf={record && `/api/handovers/${record.id}/pdf`}
      menu={record && (status === "cancelled"
        ? [{ label: "Return to Draft", icon: RotateCcw, onSelect: () => move("draft", "BASTP returned to draft"), edits: true }]
        : signed ? [] : [{ label: "Cancel BASTP", icon: Ban, onSelect: cancel, edits: true }])}
      remove={record && { rule: REMOVAL.WorkHandover, row: record }}
    >
      <Section fields>
        {record ? (
          <>
            <Value label="Sales Order"><Link className="link" href={`/sales/orders/${record.soId}`}>{record.salesOrder.soNumber}</Link></Value>
            <Value label="Customer">{record.salesOrder.customer.name}</Value>
            <Value label="Customer PO">{record.salesOrder.poNumber}, {tanggal(record.salesOrder.poDate)}</Value>
            {record.salesOrder.spmkNumber && <Value label="SPMK">{record.salesOrder.spmkNumber}{record.salesOrder.spmkDate && `, ${tanggal(record.salesOrder.spmkDate)}`}</Value>}
          </>
        ) : (
          <Field label="Sales Order" required hint="Only confirmed orders of services without a BASTP are listed." wide>
            <OrderPicker value={draft.soId} onChange={(soId) => void chooseOrder(soId)} only={(o) => !!o.progress?.service && ["waiting_handover", "waiting_payment"].includes(o.progress.key)} />
          </Field>
        )}
        <Field label="BASTP number" required={!!record} hint={record ? undefined : "Leave empty to use the next number."}><Input {...bind("number")} readOnly={fixed} placeholder={record ? undefined : "Next number"} /></Field>
        <Field label="BASTP date" required><Input {...bind("handoverDate")} type="date" readOnly={fixed} /></Field>
        <Field label="Signed at" required hint="City named at the end of the letter."><Input {...bind("place")} readOnly={fixed} placeholder="Jakarta" /></Field>
      </Section>
      <Section title="Finished work" note="One job per line. Each line becomes a point in the letter.">
        <Textarea {...bind("works")} rows={4} aria-label="Finished work" required readOnly={fixed} />
      </Section>
      <Section title="Signatures on the BASTP" fields>
        <Field label="Name for our company"><Input {...bind("handedByName")} readOnly={fixed} /></Field>
        <Field label="Position"><Input {...bind("handedByTitle")} readOnly={fixed} placeholder="Marketing Manager" /></Field>
        <Field label="Name for the customer"><Input {...bind("receivedByName")} readOnly={fixed} /></Field>
        <Field label="Position at the customer"><Input {...bind("receivedByTitle")} readOnly={fixed} /></Field>
      </Section>
      <Section title="Note" note="Internal, not printed."><Textarea {...bind("notes")} rows={2} aria-label="Note" /></Section>
    </RecordPage>
  );
}
