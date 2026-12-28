"use client";

import Link from "next/link";
import { Ban, RotateCcw } from "lucide-react";
import { useCanEdit } from "@/components/permissions";
import { OrderPicker, PurchaseOrderPicker, SupplierPicker, type PurchaseOrderRow } from "@/components/pickers";
import { Field, Lines, Loaded, RecordPage, Section, Totals, Value, type LineColumn } from "@/components/record";
import { amountColumn, lineTrouble, nameColumn, newPriced, partColumn, priceColumn, pricedOf, quantityColumn, sumOf, unitColumn, type PricedGoods } from "@/components/record/goods";
import { PphFields } from "@/components/record/pph-fields";
import { TermsField } from "@/components/record/terms-field";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { approveMismatch, revokeMismatch } from "@/lib/bill-match";
import { ask } from "@/lib/dialog";
import { counted, addDays, isoDate, rupiah, tanggal } from "@/lib/format";
import { computeInvoiceMoney } from "@/lib/invoice-money";
import { dueDateFor } from "@/lib/payment-terms";
import { useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { formatTaxInvoiceNumber } from "@/lib/tax-invoice";
import { useRecordForm } from "@/lib/use-record-form";

interface Bill {
  id: string;
  companyId: string;
  billNumber: string;
  billKind: string;
  supplierId: string;
  supplier: { name: string };
  purchaseOrder: { id: string; poNumber: string } | null;
  soId: string | null;
  salesOrder: { soNumber: string } | null;
  vendorInvoiceNumber: string | null;
  vendorTaxInvoiceNumber: string | null;
  vendorTaxInvoiceDate: string | null;
  billDate: string;
  dueDate: string | null;
  paymentTerms: string | null;
  ppnPercent: string;
  paidAmount: string;
  pphAmount: string;
  pphProofNumber: string | null;
  pphProofDate: string | null;
  pphRemittedAt: string | null;
  matchStatus: string | null;
  matchNote: string | null;
  matchOverrideBy: string | null;
  matchOverrideAt: string | null;
  matchOverrideNote: string | null;
  status: string;
  notes: string | null;
  items: { id: string; partNumber: string | null; soId: string | null; description: string; quantity: string; unit: string | null; unitPrice: string; subtotal: string; notes: string | null }[];
}

interface Line extends PricedGoods {
  /** Keeps the tie to the PO line that the 3-way match reads. */
  id?: string;
  soId: string;
  notes: string;
}

const blank = (): Line => ({ ...newPriced, soId: "", notes: "" });
const orderColumn: LineColumn<Line> = {
  label: "For SO",
  width: "210px",
  cell: (line, put, i) => <OrderPicker aria-label={`For Sales Order, line ${i + 1}`} value={line.soId} onChange={(soId) => put({ soId })} placeholder="Same" />,
};
const COLUMNS = [partColumn<Line>(), nameColumn<Line>({ key: "notes", label: "Note" }), quantityColumn<Line>(), unitColumn<Line>(), priceColumn<Line>(), amountColumn<Line>(), orderColumn];

export function BillForm({ id }: { id?: string }) {
  const record = useRecords<Bill>(id ? `/api/bills/${id}` : null);
  return <Loaded of={[record]}>{() => <Sheet record={record.data} />}</Loaded>;
}

function Sheet({ record }: { record?: Bill }) {
  const mayPay = useCanEdit(["finance"]);
  const form = useRecordForm({
    api: "/api/bills",
    list: "/supply-chain/bills",
    noun: "Bill",
    record,
    make: (b) => ({
      poId: "",
      supplierId: b?.supplierId ?? "",
      soId: b?.soId ?? "",
      vendorInvoiceNumber: b?.vendorInvoiceNumber ?? "",
      billDate: isoDate(b?.billDate ?? new Date()),
      dueDate: b ? (b.dueDate ? isoDate(b.dueDate) : "") : addDays(isoDate(), 30),
      paymentTerms: b?.paymentTerms ?? "",
      ppnPercent: Number(b?.ppnPercent ?? 11),
      pphAmount: Number(b?.pphAmount ?? 0),
      pphProofNumber: b?.pphProofNumber ?? "",
      pphProofDate: b?.pphProofDate ? isoDate(b.pphProofDate) : "",
      pphRemittedAt: b?.pphRemittedAt ? isoDate(b.pphRemittedAt) : "",
      status: b?.status ?? "received",
      notes: b?.notes ?? "",
      lines: b?.items.length ? b.items.map((i): Line => ({ ...pricedOf(i), id: i.id, soId: i.soId ?? "", notes: i.notes ?? "" })) : [blank()],
    }),
    body: ({ lines, poId, ...d }) => ({
      ...d,
      poId: record ? undefined : poId || null,
      soId: d.soId || null,
      pphProofDate: d.pphProofDate || null,
      pphRemittedAt: d.pphRemittedAt || null,
      items: lines.map((l) => ({ ...l, soId: l.soId || null })),
    }),
    check: (d) => (!d.supplierId ? "Choose the vendor first." : lineTrouble(d.lines)),
  });
  const { draft, set, bind, pick, num, act, busy } = form;
  const status = record?.status ?? draft.status;
  const po = record?.purchaseOrder;
  const sum = sumOf(draft.lines);
  const ppn = (sum * draft.ppnPercent) / 100;
  const total = sum + ppn;
  const money = computeInvoiceMoney({
    grandTotal: total,
    paidAmount: Number(record?.paidAmount ?? 0) - Number(record?.pphAmount ?? 0) + draft.pphAmount,
    pphAmount: draft.pphAmount,
    status,
    dueDate: draft.dueDate || null,
  });
  const auto = dueDateFor(draft.billDate, draft.paymentTerms) !== null;
  const schedule = (patch: { billDate?: string; paymentTerms?: string }) => set((d) => {
    const next = { billDate: d.billDate, paymentTerms: d.paymentTerms, ...patch };
    return { ...next, dueDate: dueDateFor(next.billDate, next.paymentTerms) ?? d.dueDate };
  });
  const copyOrder = (poId: string, row?: PurchaseOrderRow) => set(row ? { poId, supplierId: row.supplierId, lines: row.items.map((i): Line => ({ ...blank(), ...pricedOf(i) })) } : { poId });

  const blocked = !!record && ["variance", "not_received"].includes(record.matchStatus ?? "");
  const cancel = async () => {
    const yes = await ask({
      title: `Cancel bill ${record?.billNumber}?`,
      text: money.cashPaid > 0 ? `Its payable is removed from the reports. Payments of ${rupiah(money.cashPaid)} already recorded are not cancelled.` : "Its payable is removed from the reports. The bill number is kept.",
      confirm: "Cancel bill",
      tone: "danger",
    });
    if (yes) act({ status: "cancelled" }, "Bill cancelled");
  };

  return (
    <RecordPage
      form={form}
      title={record?.billNumber ?? "New vendor bill"}
      kind={record?.billKind === "down_payment" ? "Vendor down payment (DP) bill" : "Vendor bill"}
      listLabel="Vendor bills"
      api="/api/bills"
      area={["finance", "purchasing"]}
      type="Bill"
      files
      status={{ kind: "Bill", value: status }}
      notices={record && (
        <>
          {money.isOverdue && <p className="note" data-tone="danger">Overdue by {counted(money.daysOverdue, "day")} (since {tanggal(draft.dueDate)}). Remaining to pay {rupiah(money.balanceDue)}.</p>}
          {blocked && !record.matchOverrideAt && status !== "cancelled" && (
            <div className="note" data-tone="warning">
              <p className="flex-1"><strong>Does not match the PO and goods receipt yet.</strong> {record.matchNote}</p>
              {mayPay && status !== "draft" && <Button type="button" variant="outline" size="sm" onClick={() => void approveMismatch(record)}>Approve exception</Button>}
            </div>
          )}
          {blocked && record.matchOverrideAt && (
            <div className="note" data-tone="info">
              <p className="flex-1">Difference from the PO approved by {record.matchOverrideBy} on {tanggal(record.matchOverrideAt)}: {record.matchOverrideNote}</p>
              {mayPay && money.balanceDue > 0.5 && <Button type="button" variant="outline" size="sm" onClick={() => void revokeMismatch(record)}>Revoke</Button>}
            </div>
          )}
        </>
      )}
      actions={record && (
        <>
          {status === "draft" && (po
            ? <Button asChild><Link href={`/supply-chain/purchase-orders/${po.id}#tagihan`}>Record received bill on the PO</Link></Button>
            : <Button type="button" disabled={!!busy} onClick={() => act({ status: "received" }, "Bill recorded as received")}>Bill received</Button>)}
          {mayPay && !["draft", "cancelled"].includes(status) && money.balanceDue > 0.5 && <Button asChild><Link href={`/supply-chain/vendor-payments/new?billId=${record.id}`}>Record payment</Link></Button>}
        </>
      )}
      menu={record && [status === "cancelled"
        ? { label: "Return to Draft", icon: RotateCcw, onSelect: () => act({ status: "draft" }, "Bill returned to draft"), edits: true }
        : { label: "Cancel bill", icon: Ban, onSelect: cancel, edits: true }]}
      remove={record && { rule: REMOVAL.Bill, row: record }}
    >
      <Section fields>
        {!record && (
          <Field
            label="From PO"
            hint={draft.poId ? <>To match it with the goods received, record a PO bill from its PO page. <Link className="link" href={`/supply-chain/purchase-orders/${draft.poId}#tagihan`}>Open PO</Link></> : "The vendor and items are copied automatically."}
            wide
          >
            <PurchaseOrderPicker value={draft.poId} onChange={copyOrder} only={(p) => !["draft", "cancelled"].includes(p.status)} />
          </Field>
        )}
        <Field label="Vendor" required><SupplierPicker {...pick("supplierId")} known={record?.supplier.name} disabled={!!po} /></Field>
        <Field label="Bill date" required><Input type="date" value={draft.billDate} onChange={(e) => schedule({ billDate: e.target.value })} /></Field>
        <Field label="Vendor invoice number" hint={record ? undefined : "The same number from the same vendor will be refused."}><Input {...bind("vendorInvoiceNumber")} /></Field>
        <Field label="Payment terms"><TermsField value={draft.paymentTerms} onChange={(paymentTerms) => schedule({ paymentTerms })} /></Field>
        <Field label="For Sales Order" hint="The cost counts toward this order's margin."><OrderPicker {...pick("soId")} known={record?.salesOrder?.soNumber} placeholder="Not tied to a sale" /></Field>
        <Field label="Due date" hint={auto ? "Calculated from the payment terms." : undefined}><Input {...bind("dueDate")} type="date" readOnly={auto} /></Field>
        {!record && (
          <Field label="Save as"><Select {...bind("status")}><option value="received">Received, becomes a payable now</option><option value="draft">Draft, not a payable yet</option></Select></Field>
        )}
      </Section>
      <Section title="Billed items">
        <Lines label="Billed items" lines={draft.lines} onChange={(lines) => set({ lines })} columns={COLUMNS} blank={blank} addLabel="Add item" />
        <Totals rows={[["Subtotal", sum], [`PPN ${draft.ppnPercent}%`, ppn]]} grand={["Bill total", total]} />
        {(draft.pphAmount > 0 || money.cashPaid > 0) && (
          <Totals
            rows={[...(draft.pphAmount > 0 ? [["PPh 23 we withhold", -draft.pphAmount] as [string, number]] : []), ...(money.cashPaid > 0 ? [["Paid so far", -money.cashPaid] as [string, number]] : [])]}
            grand={money.overpaidAmount > 0.5 ? ["Overpayment", money.overpaidAmount] : ["Remaining to pay", money.balanceDue]}
          />
        )}
      </Section>
      <Section title="Tax and notes" fields>
        <Field label="PPN (%)"><NumberInput {...num("ppnPercent")} max={100} /></Field>
        {record?.vendorTaxInvoiceNumber && <Value label="Vendor tax invoice">{formatTaxInvoiceNumber(record.vendorTaxInvoiceNumber)}{record.vendorTaxInvoiceDate ? `, ${tanggal(record.vendorTaxInvoiceDate)}` : ""}</Value>}
        <PphFields
          label="PPh 23 we withhold (Rp)"
          hint="The vendor is paid the remainder, and we remit the PPh to the state."
          amount={draft.pphAmount}
          onAmount={(pphAmount) => set({ pphAmount })}
          base={sum}
          proof={bind("pphProofNumber")}
          proofDate={bind("pphProofDate")}
        />
        {draft.pphAmount > 0 && <Field label="PPh remitted on" hint="Filling in this date creates the PPh remittance journal."><Input {...bind("pphRemittedAt")} type="date" /></Field>}
        <Field label="Note" wide><Textarea {...bind("notes")} rows={2} /></Field>
      </Section>
    </RecordPage>
  );
}
