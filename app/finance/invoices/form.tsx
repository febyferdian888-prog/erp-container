"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Ban, Receipt, RotateCcw } from "lucide-react";
import { CustomerPicker, OrderPicker, type OrderRow } from "@/components/pickers";
import { useCanEdit } from "@/components/permissions";
import { Field, Lines, Loaded, RecordPage, Section, Totals, Value } from "@/components/record";
import { FlowNotes, SignOff, useFlow } from "@/components/record/flow";
import { amountColumn, lineTrouble, nameColumn, newPriced, partColumn, priceColumn, pricedOf, quantityColumn, sumOf, unitColumn, type PricedGoods } from "@/components/record/goods";
import { PphFields } from "@/components/record/pph-fields";
import { TermsField } from "@/components/record/terms-field";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { ask } from "@/lib/dialog";
import { counted, addDays, isoDate, rupiah, tanggal } from "@/lib/format";
import { computeInvoiceMoney } from "@/lib/invoice-money";
import { dueDateFor } from "@/lib/payment-terms";
import { send, useRecords } from "@/lib/records";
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
  grandTotal: string;
  paidAmount: string;
  pphAmount: string;
  pphProofNumber: string | null;
  pphProofDate: string | null;
  taxInvoiceNumber: string | null;
  taxInvoiceDate: string | null;
  status: string;
  validatedByName: string | null;
  validatedAt: string | null;
  flow: number | null;
  notes: string | null;
  items: Item[];
}

interface Order extends OrderRow {
  items: Item[];
}

const blank = (): PricedGoods => ({ ...newPriced });
const COLUMNS = [partColumn<PricedGoods>(), nameColumn<PricedGoods>(), quantityColumn<PricedGoods>(), unitColumn<PricedGoods>(), priceColumn<PricedGoods>(), amountColumn<PricedGoods>()];
const fromOrder = (o: Order) => ({ soId: o.id, customerId: o.customerId, lines: o.items.map(pricedOf) });

export function InvoiceForm({ id }: { id?: string }) {
  const soId = useSearchParams().get("soId");
  const record = useRecords<Invoice>(id ? `/api/invoices/${id}` : null);
  const order = useRecords<Order>(!id && soId ? `/api/sales-orders/${soId}` : null);
  return <Loaded of={[record, order]}>{() => <Sheet record={record.data} order={order.data} />}</Loaded>;
}

function Sheet({ record, order }: { record?: Invoice; order?: Order }) {
  const taxes = useCanEdit(["finance"]);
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
      lines: i?.items.length ? i.items.map(pricedOf) : [blank()],
      ...(order && fromOrder(order)),
    }),
    body: ({ lines, soId, taxInvoiceNumber, taxInvoiceDate, ...d }) => ({
      ...d,
      soId: soId || undefined,
      pphProofDate: d.pphProofDate || null,
      ...(record ? { taxInvoiceNumber, taxInvoiceDate: taxInvoiceDate || null, status: record.status } : {}),
      items: lines.map((l, i) => ({ ...l, lineNumber: i + 1 })),
    }),
    check: (d) => (!record && !d.soId ? "Choose the Sales Order to invoice." : !d.customerId ? "Choose the customer first." : lineTrouble(d.lines, { part: !record && !d.soId })),
  });
  const { draft, set, bind, pick, num, act, busy } = form;
  const status = record?.status ?? "draft";
  const flow = useFlow("Invoice", record?.id);
  const source = useFlow("SalesOrder", record ? undefined : draft.soId || undefined);
  const current = !!record && record.flow !== null;
  const collecting = !["draft", "cancelled"].includes(status);
  const open = !flow?.locks.some((l) => l.rule === "invoice.validation");
  const sum = sumOf(draft.lines);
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
      kind="Sales invoice"
      listLabel="Invoices"
      api="/api/invoices"
      area={["sales", "finance"]}
      type="Invoice"
      files
      status={{ kind: "Invoice", value: status }}
      pdf={record && `/api/invoices/${record.id}/pdf`}
      notices={!record ? <FlowNotes state={source} ahead only={["order.delivery"]} /> : (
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
            <OrderPicker value={draft.soId} onChange={(soId, row) => set(row ? fromOrder(row as Order) : { soId })} only={(o) => o.status !== "cancelled"} />
          </Field>
        )}
        <Field label="Customer" required><CustomerPicker {...pick("customerId")} known={record?.customer.name} /></Field>
        <Field label="Invoice date" required><Input type="date" value={draft.invoiceDate} onChange={(e) => schedule({ invoiceDate: e.target.value })} /></Field>
        <Field label="Payment terms"><TermsField value={draft.paymentTerms} onChange={(paymentTerms) => schedule({ paymentTerms })} /></Field>
        <Field label="Due date" hint={auto ? "Calculated from the payment terms." : undefined}><Input {...bind("dueDate")} type="date" readOnly={auto} /></Field>
      </Section>
      <Section title="Items and services">
        <Lines label="Items and services" lines={draft.lines} onChange={(lines) => set({ lines })} columns={COLUMNS} blank={blank} addLabel="Add item" />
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
