"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Ban, RotateCcw, SlidersHorizontal } from "lucide-react";
import { CustomerPicker } from "@/components/pickers";
import { Approval, Field, Lines, Loaded, RecordPage, Section, Totals } from "@/components/record";
import { amountColumn, goodsOf, lineTrouble, nameColumn, newPriced, partColumn, priceColumn, pricedOf, quantityColumn, sumOf, times, unitColumn, type PricedGoods } from "@/components/record/goods";
import { TermsField } from "@/components/record/terms-field";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { StatusBadge } from "@/components/ui/status-badge";
import { ask, askText } from "@/lib/dialog";
import { counted, addDays, daysBetween, isoDate, nominal, rupiah, tanggal } from "@/lib/format";
import { useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { useRecordForm } from "@/lib/use-record-form";
import { Forecast } from "../pipeline/forecast";

interface CustomerPo {
  id: string;
  soNumber: string;
  poNumber: string;
  poDate: string;
  status: string;
  items: { quantity: string; unitPrice: string }[];
  invoices: { invoiceNumber: string; status: string }[];
}

interface Quotation {
  id: string;
  companyId: string;
  number: string;
  customerId: string;
  customer: { name: string };
  quotationDate: string;
  expiryDate: string;
  paymentTerms: string | null;
  validityDays: number | null;
  pic: string | null;
  ppnPercent: string;
  pphPercent: string;
  notes: string | null;
  status: string;
  probability: number | null;
  salesPic: string | null;
  targetCloseDate: string | null;
  nextFollowUpAt: string | null;
  winLossReason: string | null;
  items: { partNumber: string | null; description: string; specification: string | null; quantity: string; unit: string; unitPrice: string; subtotal: string; notes: string | null }[];
  salesOrders: CustomerPo[];
}

interface SourceRfq {
  id: string;
  number: string;
  customerId: string;
  description: string | null;
  items: { id: string; partNumber: string | null; description: string; quantity: string; unit: string | null; notes: string | null }[];
}

interface Line extends PricedGoods {
  specification: string;
  notes: string;
  /** Price a vendor gave for this line of the RFQ. */
  cost?: Sourced;
}

interface Sourced {
  rfqItemId: string;
  chosen: boolean;
  vendor: string | null;
  unitPrice: number | null;
  leadTimeDays: number | null;
}

const blank = (): Line => ({ ...newPriced, specification: "", notes: "" });
const PRICE = priceColumn<Line>();

/** Selling price, with what the vendor asked for the same goods below it. */
function PriceCell({ line, put, row }: { line: Line; put: (patch: Partial<Line>) => void; row: number }) {
  const { cost } = line;
  return (
    <>
      <NumberInput money value={line.unitPrice} aria-label={`${PRICE.label}, line ${row}`} onValue={(unitPrice) => put({ unitPrice, subtotal: times(line.quantity, unitPrice) })} />
      {cost?.unitPrice != null && <p className="part-hint" data-tone="info">Vendor {rupiah(cost.unitPrice)}, {cost.vendor}{cost.leadTimeDays ? `, ${counted(cost.leadTimeDays, "day")}` : ""}</p>}
    </>
  );
}

const COLUMNS = [partColumn<Line>(), nameColumn<Line>({ key: "specification", label: "Specification" }, { key: "notes", label: "Note" }), quantityColumn<Line>(), unitColumn<Line>(), { ...PRICE, cell: (line: Line, put: (patch: Partial<Line>) => void, i: number) => <PriceCell line={line} put={put} row={i + 1} /> }, amountColumn<Line>()];

export function QuotationForm({ id }: { id?: string }) {
  const from = useSearchParams();
  const rfqId = id ? null : from.get("rfqId");
  const record = useRecords<Quotation>(id ? `/api/quotations/${id}` : null);
  const rfq = useRecords<SourceRfq>(rfqId ? `/api/rfqs/${rfqId}` : null);
  const prices = useRecords<{ items: Sourced[] }>(rfqId ? `/api/rfqs/${rfqId}/sourcing` : null);
  return <Loaded of={[record, rfq, prices]}>{() => <Sheet record={record.data} rfq={rfq.data} prices={prices.data?.items} customerId={from.get("customerId") ?? ""} />}</Loaded>;
}

function Sheet({ record, rfq, prices, customerId }: { record?: Quotation; rfq?: SourceRfq; prices?: Sourced[]; customerId: string }) {
  const form = useRecordForm({
    api: "/api/quotations",
    list: "/sales/quotations",
    noun: "Quotation",
    record,
    make: (q) => ({
      customerId: q?.customerId ?? rfq?.customerId ?? customerId,
      quotationDate: isoDate(q?.quotationDate ?? new Date()),
      expiryDate: q ? isoDate(q.expiryDate) : addDays(isoDate(), 14),
      paymentTerms: q?.paymentTerms ?? "",
      validityDays: q?.validityDays ?? 14,
      pic: q?.pic ?? "",
      ppnPercent: Number(q?.ppnPercent ?? 11),
      pphPercent: Number(q?.pphPercent ?? 0),
      notes: q?.notes ?? "",
      lines: q?.items.length
        ? q.items.map((i): Line => ({ ...pricedOf(i), specification: i.specification ?? "", notes: i.notes ?? "" }))
        : rfq?.items.length
          ? rfq.items.map((i): Line => ({ ...blank(), ...goodsOf(i), notes: i.notes ?? "", cost: prices?.find((p) => p.rfqItemId === i.id) }))
          : [blank()],
    }),
    body: ({ lines, ...d }) => ({
      ...d,
      rfqId: record ? undefined : rfq?.id,
      items: lines.map(({ cost: _, ...l }, i) => ({ ...l, lineNumber: i + 1, specification: l.specification || null })),
    }),
    check: (d) => (!d.customerId ? "Choose the customer first." : lineTrouble(d.lines, { part: !record })),
  });
  const { draft, set, bind, pick, num, act, busy } = form;
  const [planning, setPlanning] = useState(false);
  const status = record?.status ?? "draft";
  const sum = sumOf(draft.lines);
  const ppn = (sum * draft.ppnPercent) / 100;
  const pph = (sum * draft.pphPercent) / 100;

  const markSent = async () => {
    const yes = await ask({
      title: "Mark this quotation as sent?",
      text: "The system does not send email. This button records that you have given the quotation to the customer, then saves a copy of its PDF as an attachment.",
      confirm: "Mark as sent",
    });
    if (yes) act({ status: "sent" }, "Quotation marked as sent, its PDF is saved in the attachments");
  };

  const markLost = async () => {
    const reason = await askText({
      title: "Mark this quotation as rejected?",
      input: { label: "Customer's reason (optional)", placeholder: "Competitor was 8% cheaper", optional: true },
      confirm: "Mark as rejected",
    });
    if (reason !== null) act({ status: "rejected", ...(reason && { winLossReason: reason }) }, "Quotation marked as rejected");
  };

  const open = status === "draft" || status === "sent";
  const orderHref = `/sales/orders/new?quotationId=${record?.id}`;
  const hasPo = !!record?.salesOrders.length;

  return (
    <>
      <RecordPage
        form={form}
        title={record?.number ?? "New quotation"}
        kind={rfq ? `Quotation from ${rfq.number}` : "Quotation"}
        listLabel="Quotations"
        api="/api/quotations"
        area={["sales"]}
        type="Quotation"
        files
        status={{ kind: "Quotation", value: status }}
        notices={(
          <>
            {rfq?.description && <p className="note" data-tone="info"><span><strong>Requested {rfq.number}:</strong> <span className="whitespace-pre-line">{rfq.description}</span></span></p>}
            {record && <Approval passed={status !== "draft"} type="Quotation" id={record.id} />}
            {status === "rejected" && record?.winLossReason && <p className="note" data-tone="neutral">Rejection reason: {record.winLossReason}</p>}
          </>
        )}
        pdf={record && `/api/quotations/${record.id}/pdf`}
        actions={record && (
          <>
            {status === "draft" && <Button type="button" disabled={!!busy} onClick={markSent}>Mark as sent</Button>}
            {(status === "sent" || status === "accepted") && <Button asChild variant={hasPo ? "outline" : "default"}><Link href={orderHref}>{hasPo ? "Record another PO" : "Record customer PO"}</Link></Button>}
            {status === "sent" && (
              <>
                <Button type="button" variant="outline" disabled={!!busy} onClick={() => act({ status: "accepted" }, "Quotation marked as accepted")}>Accepted</Button>
                <Button type="button" variant="outline" disabled={!!busy} onClick={markLost}>Rejected</Button>
                <Button type="button" variant="outline" disabled={!!busy} onClick={() => act({ status: "expired" }, "Quotation marked as expired")}>Expired</Button>
              </>
            )}
          </>
        )}
        menu={record && [
          ...(open ? [{ label: "Set chance and follow-up", icon: SlidersHorizontal, onSelect: () => setPlanning(true), edits: true }] : []),
          ...(open ? [{ label: "Cancel quotation", icon: Ban, onSelect: () => act({ status: "cancelled" }, "Quotation cancelled"), edits: true }] : []),
          ...(["rejected", "expired", "cancelled"].includes(status) ? [{ label: "Return to Draft", icon: RotateCcw, onSelect: () => act({ status: "draft" }, "Quotation returned to draft"), edits: true }] : []),
        ]}
        remove={record && { rule: REMOVAL.Quotation, row: record }}
      >
        <Section fields>
          <Field label="Customer" required><CustomerPicker {...pick("customerId")} known={record?.customer.name} /></Field>
          <Field label="Date" required>
            <Input {...bind("quotationDate")} type="date" onChange={(e) => set((d) => ({ quotationDate: e.target.value, expiryDate: addDays(e.target.value, d.validityDays) || d.expiryDate }))} />
          </Field>
          <Field label="PIC"><Input {...bind("pic")} placeholder="Contact name at the customer" /></Field>
          <Field label="Valid until" required hint={`${counted(draft.validityDays, "day")} from the quotation date`}>
            <Input {...bind("expiryDate")} type="date" onChange={(e) => set((d) => ({ expiryDate: e.target.value, validityDays: daysBetween(d.quotationDate, e.target.value) ?? d.validityDays }))} />
          </Field>
          <Field label="Payment terms"><TermsField {...pick("paymentTerms")} /></Field>
        </Section>
        <Section title="Items and services">
          <Lines label="Items and services" lines={draft.lines} onChange={(lines) => set({ lines })} columns={COLUMNS} blank={blank} addLabel="Add item" />
          <Totals rows={[["Subtotal", sum], [`PPN ${draft.ppnPercent}%`, ppn], ...(pph ? [[`PPh ${draft.pphPercent}%`, -pph] as [string, number]] : [])]} grand={["Quotation total", sum + ppn - pph]} />
        </Section>
        <Section title="Tax and notes" fields>
          <Field label="PPN (%)"><NumberInput {...num("ppnPercent")} max={100} /></Field>
          <Field label="PPh (%)" hint="Enter 0 if the customer does not withhold PPh."><NumberInput {...num("pphPercent")} max={100} /></Field>
          <Field label="Note" wide><Textarea {...bind("notes")} rows={2} /></Field>
        </Section>
        {record && (status === "sent" || status === "accepted") && <CustomerPos pos={record.salesOrders} quoted={sum} />}
      </RecordPage>
      {planning && record && <Forecast of={{ ...record, closeDate: record.targetCloseDate, followUpAt: record.nextFollowUpAt }} onClose={() => setPlanning(false)} />}
    </>
  );
}

/** Orders that came out of this quotation, compared with what was offered. */
function CustomerPos({ pos, quoted }: { pos: CustomerPo[]; quoted: number }) {
  const worth = (po: CustomerPo) => po.items.reduce((s, i) => s + Number(i.quantity) * Number(i.unitPrice), 0);
  const ordered = pos.reduce((s, po) => s + worth(po), 0);
  const rest = quoted - ordered;
  return (
    <Section title="POs from the customer" note={pos.length ? "Values before PPN." : "None yet. Each PO received is recorded as its own Sales Order and becomes the basis for delivery orders and invoices."}>
      {pos.length > 0 && (
        <>
          <div className="lines-wrap">
            <table className="lines lines-read">
              <thead><tr><th scope="col">PO number</th><th scope="col">Date</th><th scope="col">Sales Order</th><th scope="col">Invoice</th><th scope="col" className="num">Value (Rp)</th></tr></thead>
              <tbody>
                {pos.map((po) => (
                  <tr key={po.id}>
                    <td data-label="PO number"><p className="cell"><Link className="link" href={`/sales/orders/${po.id}`}>{po.poNumber}</Link></p></td>
                    <td data-label="Date"><p className="cell">{tanggal(po.poDate)}</p></td>
                    <td data-label="Sales Order"><p className="cell">{po.soNumber}</p></td>
                    <td data-label="Invoice"><p className="cell flex flex-wrap items-center gap-x-2 gap-y-1">{po.invoices.length ? po.invoices.map((i) => <span key={i.invoiceNumber}>{i.invoiceNumber} <StatusBadge kind="Invoice" status={i.status} /></span>) : <span className="text-ink-2">None yet</span>}</p></td>
                    <td className="num" data-label="Value (Rp)"><p className="cell strong">{nominal(worth(po))}</p></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="totals">
            <div><dt>Quotation value</dt><dd>{rupiah(quoted)}</dd></div>
            <div><dt>Covered by POs</dt><dd>{rupiah(ordered)}</dd></div>
            <div className="grand"><dt>{rest >= 0 ? "Not covered by POs" : "Exceeds the quotation"}</dt><dd>{rupiah(Math.abs(rest))}</dd></div>
          </dl>
        </>
      )}
    </Section>
  );
}
