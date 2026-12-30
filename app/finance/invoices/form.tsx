"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Ban, Receipt, RotateCcw } from "lucide-react";
import { CustomerPicker, OrderPicker, type OrderRow } from "@/components/pickers";
import { useCanEdit } from "@/components/permissions";
import { Field, Lines, Loaded, RecordPage, Section, Totals, Value } from "@/components/record";
import { FlowNotes, SignOff, useFlow } from "@/components/record/flow";
import { amountColumn, FIXED_GOODS, lineTrouble, nameColumn, newPriced, partColumn, priceColumn, pricedOf, quantityColumn, sumOf, unitColumn, type PricedGoods } from "@/components/record/goods";
import { PphFields } from "@/components/record/pph-fields";
import { TermsField } from "@/components/record/terms-field";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Picker } from "@/components/ui/picker";
import { billedOf, billingTrouble, dpAmount, INVOICE_KIND, nextKind, stagedLines, type BilledInvoice, type Billing, type InvoiceKind } from "@/lib/billing";
import { ask } from "@/lib/dialog";
import { counted, addDays, isoDate, rupiah, tanggal } from "@/lib/format";
import { computeInvoiceMoney } from "@/lib/invoice-money";
import { dueDateFor } from "@/lib/payment-terms";
import { request, send, useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { formatTaxInvoiceNumber } from "@/lib/tax-invoice";
import { useRecordForm } from "@/lib/use-record-form";
import { PaymentReports } from "./payment-reports";

interface Item {
  partNumber: string | null;
  description: string;
  quantity: string;
  unit: string | null;
  unitPrice: string;
  subtotal: string;
}

interface Invoice {
  id: string;
  companyId: string;
  invoiceNumber: string;
  customerId: string;
  customer: { name: string };
  invoiceDate: string;
  dueDate: string | null;
  paymentTerms: string | null;
  ppnPercent: string;
  totalAmount: string;
  grandTotal: string;
  paidAmount: string;
  pphAmount: string;
  pphProofNumber: string | null;
  pphProofDate: string | null;
  taxInvoiceNumber: string | null;
  taxInvoiceDate: string | null;
  soId: string | null;
  kind: InvoiceKind;
  status: string;
  validatedByName: string | null;
  validatedAt: string | null;
  flow: number | null;
  notes: string | null;
  items: Item[];
}

interface Order extends OrderRow {
  billing: Billing;
  dpPercent: string | null;
  progress: { key: string };
  items: Item[];
  /** Only on an order opened by itself, not in the picker. */
  invoices?: BilledInvoice[];
}

const blank = (): PricedGoods => ({ ...newPriced });
const COLUMNS = [partColumn<PricedGoods>(), nameColumn<PricedGoods>(), quantityColumn<PricedGoods>(), unitColumn<PricedGoods>(), priceColumn<PricedGoods>(), amountColumn<PricedGoods>()];
const TITLE: Record<InvoiceKind, string> = { full: "Sales invoice", dp: "Down payment invoice", term: "Progress invoice", final: "Final invoice" };
const share = (amount: number, total: number) => (total > 0 ? Math.round((amount / total) * 10000) / 100 : 0);

/** What an order fills in. An order billed in stages needs to know its other invoices first. */
function fromOrder(o: Order, asked?: string | null) {
  const staged = o.billing === "staged";
  const kind: InvoiceKind = !staged ? "full" : asked === "dp" || asked === "term" || asked === "final" ? asked : nextKind(o, o.invoices ?? [], o.progress.key === "waiting_invoice");
  const terms = o.billing === "cbd" ? "CBD" : kind === "dp" ? "Cash" : null;
  return { soId: o.id, customerId: o.customerId, kind, amount: kind === "dp" ? dpAmount(o) : 0, lines: o.items.map(pricedOf), ...(terms && { paymentTerms: terms, dueDate: dueDateFor(isoDate(), terms) ?? "" }) };
}

export function InvoiceForm({ id }: { id?: string }) {
  const from = useSearchParams();
  const soId = from.get("soId");
  const record = useRecords<Invoice>(id ? `/api/invoices/${id}` : null);
  const source = id ? (record.data && record.data.kind !== "full" ? record.data.soId : null) : soId;
  const order = useRecords<Order>(source ? `/api/sales-orders/${source}` : null);
  return <Loaded of={[record, order]}>{() => <Sheet record={record.data} opened={order.data} asked={from.get("kind")} />}</Loaded>;
}

function Sheet({ record, opened, asked }: { record?: Invoice; opened?: Order; asked: string | null }) {
  const [chosen, setChosen] = useState<Order>();
  const order = chosen ?? opened;
  const taxes = useCanEdit(["finance"]);
  const others = order?.invoices?.filter((i) => i.id !== record?.id && i.status !== "cancelled") ?? [];
  const editing = !record || (record.status === "draft" && record.kind !== "full");
  /** Invoices made before this one, which the final invoice takes off and a progress invoice counts on from. */
  const at = record ? order?.invoices?.findIndex((i) => i.id === record.id) ?? -1 : -1;
  const before = at < 0 ? others : others.filter((o) => order!.invoices!.indexOf(o) < at);
  const linesOf = (d: { kind: InvoiceKind; amount: number; lines: PricedGoods[] }) => (d.kind !== "full" && editing && order ? stagedLines(d.kind, d.amount, order, before) : d.lines);
  const form = useRecordForm({
    api: "/api/invoices",
    list: "/finance/invoices",
    noun: "Invoice",
    record,
    make: (i) => ({
      soId: "",
      customerId: i?.customerId ?? "",
      invoiceDate: isoDate(i?.invoiceDate ?? new Date()),
      dueDate: i ? (i.dueDate ? isoDate(i.dueDate) : "") : addDays(isoDate(), 30),
      paymentTerms: i?.paymentTerms ?? "",
      ppnPercent: Number(i?.ppnPercent ?? 11),
      pphAmount: Number(i?.pphAmount ?? 0),
      pphProofNumber: i?.pphProofNumber ?? "",
      pphProofDate: i?.pphProofDate ? isoDate(i.pphProofDate) : "",
      taxInvoiceNumber: formatTaxInvoiceNumber(i?.taxInvoiceNumber),
      taxInvoiceDate: i?.taxInvoiceDate ? isoDate(i.taxInvoiceDate) : "",
      notes: i?.notes ?? "",
      kind: i?.kind ?? ("full" as InvoiceKind),
      /** Part of the order this down payment or progress invoice asks for, before PPN. */
      amount: Number(i?.totalAmount ?? 0),
      lines: i?.items.length ? i.items.map(pricedOf) : [blank()],
      ...(!i && opened && fromOrder(opened, asked)),
    }),
    body: ({ soId, taxInvoiceNumber, taxInvoiceDate, lines, ...d }) => ({
      ...d,
      soId: soId || undefined,
      pphProofDate: d.pphProofDate || null,
      ...(record ? { taxInvoiceNumber, taxInvoiceDate: taxInvoiceDate || null, status: record.status } : {}),
      items: linesOf({ ...d, lines }).map((l, i) => ({ ...l, lineNumber: i + 1 })),
    }),
    check: (d) => (!record && !d.soId ? "Choose the Sales Order to invoice." : !d.customerId ? "Choose the customer first." : (order && editing ? billingTrouble(order, d.kind, d.amount, others) : undefined) ?? (d.kind === "full" ? lineTrouble(d.lines, { part: !record && !d.soId }) : undefined)),
  });
  const { draft, set, setError, bind, pick, num, act, busy } = form;
  const status = record?.status ?? "draft";
  const flow = useFlow("Invoice", record?.id);
  const source = useFlow("SalesOrder", record ? undefined : draft.soId || undefined);
  const current = !!record && record.flow !== null;
  const collecting = !["draft", "cancelled"].includes(status);
  const open = !flow?.locks.some((l) => l.rule === "invoice.validation");
  const staged = draft.kind !== "full";
  const lines = linesOf(draft);
  const bill = order && billedOf(order.billing, order.items, others);
  const sum = sumOf(lines);
  const ppn = (sum * draft.ppnPercent) / 100;
  const total = sum + ppn;
  const saved = Number(record?.pphAmount ?? 0);
  const money = computeInvoiceMoney({
    grandTotal: total,
    paidAmount: Number(record?.paidAmount ?? 0) - saved + draft.pphAmount,
    pphAmount: draft.pphAmount,
    status,
    dueDate: draft.dueDate || null,
  });
  const auto = dueDateFor(draft.invoiceDate, draft.paymentTerms) !== null;
  const schedule = (patch: { invoiceDate?: string; paymentTerms?: string }) => set((d) => {
    const next = { invoiceDate: d.invoiceDate, paymentTerms: d.paymentTerms, ...patch };
    return { ...next, dueDate: dueDateFor(next.invoiceDate, next.paymentTerms) ?? d.dueDate };
  });

  const chooseOrder = async (soId: string, row?: OrderRow) => {
    set({ soId, kind: "full" });
    setChosen(undefined);
    if (!soId) return;
    try {
      const full = (row as Order | undefined)?.billing === "staged" ? await request<Order>(`/api/sales-orders/${soId}`) : (row as Order);
      setChosen(full);
      set(fromOrder(full));
    } catch (reason) {
      setError((reason as Error).message);
    }
  };
  const chooseKind = (kind: InvoiceKind) => set({ kind, amount: kind === "dp" && order ? dpAmount(order) : 0 });

  const cancel = async () => {
    const yes = await ask({
      title: `Cancel invoice ${record?.invoiceNumber}?`,
      text: money.cashPaid > 0 ? `Its receivable is removed from the reports. The ${rupiah(money.cashPaid)} already received stays recorded on its receipts.` : "Its receivable is removed from the reports. The invoice number is kept.",
      confirm: "Cancel invoice",
      tone: "danger",
    });
    if (yes) act({ status: "cancelled" }, "Invoice cancelled");
  };

  return (
    <RecordPage
      form={form}
      title={record?.invoiceNumber ?? "New invoice"}
      kind={TITLE[draft.kind]}
      listLabel="Invoices"
      api="/api/invoices"
      area={["sales", "finance"]}
      type="Invoice"
      files
      status={{ kind: "Invoice", value: status }}
      pdf={record && `/api/invoices/${record.id}/pdf`}
      notices={!record ? <FlowNotes state={source} ahead only={draft.kind === "dp" || draft.kind === "term" ? [] : ["order.delivery"]} /> : (
        <>
          {collecting || status === "draft" ? <FlowNotes state={flow} only={status === "draft" ? ["order.delivery"] : ["invoice.validation"]} /> : null}
          {money.isOverdue && <p className="note" data-tone="danger">Overdue by {counted(money.daysOverdue, "day")} (since {tanggal(draft.dueDate)}). Balance due {rupiah(money.balanceDue)}.</p>}
          {money.paymentState === "overpaid" && !money.isCancelled && <p className="note" data-tone="warning">Payments exceed the invoice by {rupiah(money.overpaidAmount)}. The difference belongs to the customer and is not a receivable.</p>}
          {status === "draft" && draft.ppnPercent > 0 && !draft.taxInvoiceNumber.trim() && <p className="note" data-tone="info">{taxes ? "Enter the tax invoice number before marking this invoice as sent." : "Finance enters the tax invoice number, then this invoice can be sent."}</p>}
        </>
      )}
      actions={record && (
        <>
          {status === "draft" && (taxes || !draft.ppnPercent || draft.taxInvoiceNumber.trim()) && <Button type="button" disabled={!!busy} onClick={() => act({ status: "sent" }, "Invoice marked as sent")}>Mark as sent</Button>}
          {collecting && taxes && open && money.balanceDue > 0.5 && <Button asChild><Link href={`/finance/kwitansi/new?invoiceId=${record.id}`}>Record payment</Link></Button>}
        </>
      )}
      menu={record && [
        { label: "Receipt (PDF)", icon: Receipt, href: `/api/invoices/${record.id}/kwitansi`, external: true },
        ...(status === "sent" || status === "cancelled" ? [{ label: "Return to Draft", icon: RotateCcw, onSelect: () => act({ status: "draft" }, "Invoice returned to draft"), edits: true }] : []),
        ...(status !== "cancelled" ? [{ label: "Cancel invoice", icon: Ban, onSelect: cancel, edits: true }] : []),
      ]}
      remove={record && { rule: REMOVAL.Invoice, row: record }}
      after={record && collecting && (
        <>
          {current && (
            <SignOff
              title="Confirmed by the customer"
              note="Record who at the customer agreed that the invoice and tax invoice are correct. Payments can be recorded after that."
              area={["sales", "finance"]}
              nameLabel="Confirmed by"
              dateLabel="Date confirmed"
              confirm="Record confirmation"
              signed={record.validatedAt ? { name: record.validatedByName, date: record.validatedAt } : null}
              signedText="Invoice confirmed by"
              onSign={(name, date) => send(`/api/invoices/${record.id}/validate`, "POST", { name, date })}
              done="Customer confirmation recorded"
              onUndo={() => send(`/api/invoices/${record.id}/validate`, "POST", { undo: true })}
            />
          )}
          <PaymentReports invoiceId={record.id} left={money.balanceDue} />
        </>
      )}
    >
      <Section fields>
        {!record && (
          <Field label="Sales Order" required hint="The customer and items are copied automatically." wide>
            <OrderPicker value={draft.soId} onChange={(soId, row) => void chooseOrder(soId, row)} only={(o) => o.status !== "cancelled"} />
          </Field>
        )}
        {!record && order?.billing === "staged" && (
          <Field label="Invoice for" required>
            <Picker value={draft.kind} onChange={(kind) => kind && chooseKind(kind as InvoiceKind)} choices={(["dp", "term", "final"] as const).filter((k) => k !== "dp" || (Number(order.dpPercent ?? 0) > 0 && !others.some((i) => i.kind === "dp"))).map((k) => ({ value: k, label: INVOICE_KIND[k] }))} />
          </Field>
        )}
        {(draft.kind === "dp" || draft.kind === "term") && bill && editing && (
          <>
            <Field label="Share of the order (%)"><NumberInput name="share" value={share(draft.amount, bill.total)} max={100} onValue={(p) => set({ amount: Math.round((bill.total * p) / 100) })} /></Field>
            <Field label="Amount before PPN (Rp)" required hint={`${rupiah(bill.left)} of ${rupiah(bill.total)} is still to be invoiced.`}><NumberInput {...num("amount")} money /></Field>
          </>
        )}
        <Field label="Customer" required><CustomerPicker {...pick("customerId")} known={record?.customer.name} disabled={staged} /></Field>
        <Field label="Invoice date" required><Input type="date" value={draft.invoiceDate} onChange={(e) => schedule({ invoiceDate: e.target.value })} /></Field>
        <Field label="Payment terms"><TermsField value={draft.paymentTerms} onChange={(paymentTerms) => schedule({ paymentTerms })} /></Field>
        <Field label="Due date" hint={auto ? "Calculated from the payment terms." : undefined}><Input {...bind("dueDate")} type="date" readOnly={auto} /></Field>
      </Section>
      <Section title="Items and services">
        {staged ? <Lines label="Items and services" lines={lines} columns={FIXED_GOODS} /> : <Lines label="Items and services" lines={draft.lines} onChange={(lines) => set({ lines })} columns={COLUMNS} blank={blank} addLabel="Add item" />}
        <Totals rows={[["Subtotal", sum], [`PPN ${draft.ppnPercent}%`, ppn]]} grand={["Invoice total", total]} />
        {(draft.pphAmount > 0 || money.cashPaid > 0) && (
          <Totals
            rows={[...(draft.pphAmount > 0 ? [["PPh 23 withheld by customer", -draft.pphAmount] as [string, number]] : []), ...(money.cashPaid > 0 ? [["Payments received", -money.cashPaid] as [string, number]] : [])]}
            grand={money.overpaidAmount > 0.5 ? ["Overpayment", money.overpaidAmount] : ["Balance due", money.balanceDue]}
          />
        )}
      </Section>
      <Section title="Tax and notes" fields>
        <Field label="PPN (%)"><NumberInput {...num("ppnPercent")} max={100} /></Field>
        {record && !taxes && <Value label="Tax invoice">{record.taxInvoiceNumber ? `${formatTaxInvoiceNumber(record.taxInvoiceNumber)}${record.taxInvoiceDate ? `, ${tanggal(record.taxInvoiceDate)}` : ""}` : "Not entered by Finance yet"}</Value>}
        {record && taxes && (
          <>
            <Field label="Tax invoice number" hint={draft.ppnPercent > 0 ? "17 digits from Coretax, required before the invoice is marked as sent." : "Not needed for invoices without PPN."}><Input {...bind("taxInvoiceNumber")} inputMode="numeric" placeholder="04002600012345678" /></Field>
            <Field label="Tax invoice date"><Input {...bind("taxInvoiceDate")} type="date" /></Field>
          </>
        )}
        {taxes && <PphFields
          label="PPh 23 withheld (Rp)"
          hint="Fill this in if the customer withholds PPh and transfers only the remainder."
          amount={draft.pphAmount}
          onAmount={(pphAmount) => set({ pphAmount })}
          base={sum}
          proof={bind("pphProofNumber")}
          proofDate={bind("pphProofDate")}
        />}
        <Field label="Note" wide><Textarea {...bind("notes")} rows={2} /></Field>
      </Section>
    </RecordPage>
  );
}
