"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Ban, CheckCheck, RotateCcw } from "lucide-react";
import { useCanEdit } from "@/components/permissions";
import { CustomerPicker } from "@/components/pickers";
import { Field, Lines, Loaded, OrderSteps, RecordPage, Section, Totals } from "@/components/record";
import { amountColumn, lineTrouble, nameColumn, newPriced, partColumn, priceColumn, pricedOf, quantityColumn, sumOf, unitColumn, type PricedGoods } from "@/components/record/goods";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Picker } from "@/components/ui/picker";
import { ask } from "@/lib/dialog";
import { isoDate, tanggal } from "@/lib/format";
import { request, useChoices, useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { useRecordForm } from "@/lib/use-record-form";

interface Item {
  id: string;
  partNumber: string | null;
  description: string;
  quantity: string;
  unit: string | null;
  unitPrice: string;
  subtotal: string;
  notes: string | null;
}

interface Order {
  id: string;
  companyId: string;
  soNumber: string;
  customerId: string;
  customer: { name: string };
  poNumber: string;
  poDate: string;
  deliveryDate: string | null;
  status: string;
  notes: string | null;
  items: Item[];
  deliveries: { status: string }[];
  invoices: { status: string }[];
  progress: { key: string; label: string };
}

interface QuotationRow {
  id: string;
  number: string;
  quotationDate: string;
  status: string;
  customer: { name: string };
}

interface Quotation {
  id: string;
  customerId: string;
  items: Item[];
}

interface Line extends PricedGoods {
  /** Vendor POs point at this id, so it travels with the line. */
  id?: string;
  notes: string;
}

const blank = (): Line => ({ ...newPriced, notes: "" });
const COLUMNS = [partColumn<Line>(), nameColumn<Line>({ key: "notes", label: "Note" }), quantityColumn<Line>(), unitColumn<Line>(), priceColumn<Line>(), amountColumn<Line>()];
const fromQuotation = (q: Quotation) => ({ customerId: q.customerId, lines: q.items.map((i): Line => ({ ...pricedOf(i), notes: "" })) });

export function SalesOrderForm({ id }: { id?: string }) {
  const quotationId = useSearchParams().get("quotationId");
  const record = useRecords<Order>(id ? `/api/sales-orders/${id}` : null);
  const quotation = useRecords<Quotation>(!id && quotationId ? `/api/quotations/${quotationId}` : null);
  return <Loaded of={[record, quotation]}>{() => <Sheet record={record.data} quotation={quotation.data} />}</Loaded>;
}

function Sheet({ record, quotation }: { record?: Order; quotation?: Quotation }) {
  const mayBuy = useCanEdit(["purchasing"]);
  const mayBill = useCanEdit(["finance"]);
  const quotations = useChoices<QuotationRow>(record ? null : "/api/quotations");
  const form = useRecordForm({
    api: "/api/sales-orders",
    list: "/sales/orders",
    noun: "Sales Order",
    record,
    make: (o) => ({
      quotationId: quotation?.id ?? "",
      customerId: o?.customerId ?? "",
      poNumber: o?.poNumber ?? "",
      poDate: isoDate(o?.poDate ?? new Date()),
      deliveryDate: o?.deliveryDate ? isoDate(o.deliveryDate) : "",
      notes: o?.notes ?? "",
      lines: o ? o.items.map((i): Line => ({ ...pricedOf(i), id: i.id, notes: i.notes ?? "" })) : [blank()],
      ...(quotation && fromQuotation(quotation)),
    }),
    body: ({ lines, quotationId, ...d }) => ({ ...d, deliveryDate: d.deliveryDate || null, quotationId: quotationId || null, items: lines }),
    check: (d) => (!d.customerId ? "Choose the customer first." : lineTrouble(d.lines, { part: !record })),
  });
  const { draft, set, setError, bind, pick, act } = form;

  const copyQuotation = async (quotationId: string) => {
    set({ quotationId });
    if (!quotationId) return;
    try {
      set(fromQuotation(await request<Quotation>(`/api/quotations/${quotationId}`)));
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  const cancelled = record?.status === "cancelled";
  const shipped = !!record?.deliveries.some((d) => d.status !== "cancelled");
  const billed = !!record?.invoices.some((i) => i.status !== "cancelled");
  const step = record?.progress.key ?? "";
  const buying = mayBuy && (step === "needs_purchasing" || step === "partial_purchasing");
  const total = sumOf(draft.lines);

  const closeByHand = async () => {
    const yes = await ask({
      title: "Mark this order as complete?",
      text: "For non-PKP customers who have paid in full without a delivery order and invoice. The order goes straight to complete.",
      confirm: "Mark as complete",
    });
    if (yes) act({ status: "invoiced" }, "Order marked as complete");
  };
  const cancel = async () => {
    const yes = await ask({
      title: `Cancel ${record?.soNumber}?`,
      text: shipped || billed ? "The order stops counting in sales and procurement. Delivery orders and invoices already created are not cancelled." : "The order stops counting in sales and procurement.",
      confirm: "Cancel order",
      tone: "danger",
    });
    if (yes) act({ status: "cancelled" }, "Order cancelled");
  };

  return (
    <RecordPage
      form={form}
      title={record?.soNumber ?? "New Sales Order"}
      kind={record ? `Sales Order, customer PO ${record.poNumber}` : "Sales Order"}
      listLabel="Sales Orders"
      api="/api/sales-orders"
      area={["sales"]}
      type="SalesOrder"
      files
      stages={record && <OrderSteps progress={record.progress} />}
      actions={record && !cancelled && (
        <>
          {buying && <Button asChild><Link href={`/supply-chain/purchase-orders/new?soId=${record.id}`}>Create vendor PO</Link></Button>}
          {!shipped && step !== "done" && <Button asChild variant={buying ? "outline" : "default"}><Link href={`/sales/delivery/new?soId=${record.id}`}>Create delivery order</Link></Button>}
          {!billed && mayBill && step !== "done" && <Button asChild variant={step === "waiting_invoice" ? "default" : "outline"}><Link href={`/finance/invoices/new?soId=${record.id}`}>Create invoice</Link></Button>}
        </>
      )}
      menu={record && [
        ...(!shipped && !billed && !cancelled && step !== "done" ? [{ label: "Mark as complete (non-PKP)", icon: CheckCheck, onSelect: closeByHand, edits: true }] : []),
        cancelled
          ? { label: "Reactivate", icon: RotateCcw, onSelect: () => act({ status: "confirmed" }, "Order active again"), edits: true }
          : { label: "Cancel order", icon: Ban, onSelect: cancel, edits: true },
      ]}
      remove={record && { rule: REMOVAL.SalesOrder, row: record }}
    >
      <Section fields>
        {!record && (
          <Field label="From quotation" hint="The customer and items are copied automatically." wide>
            <Picker
              value={draft.quotationId}
              onChange={copyQuotation}
              choices={quotations.data?.filter((q) => q.status === "accepted" || q.status === "sent").map((q) => ({ value: q.id, label: q.number, note: `${q.customer.name}, ${tanggal(q.quotationDate)}` }))}
              error={quotations.error}
              onRetry={quotations.reload}
              placeholder="Search quotation number, or leave empty"
            />
          </Field>
        )}
        <Field label="Customer" required><CustomerPicker {...pick("customerId")} known={record?.customer.name} /></Field>
        <Field label="Customer PO" required hint={record ? undefined : "The PO file can be attached after saving."}><Input {...bind("poNumber")} placeholder="PO number from the customer" /></Field>
        <Field label="PO date" required><Input {...bind("poDate")} type="date" /></Field>
        <Field label="Requested arrival"><Input {...bind("deliveryDate")} type="date" /></Field>
      </Section>
      <Section title="Items ordered">
        <Lines label="Items ordered" lines={draft.lines} onChange={(lines) => set({ lines })} columns={COLUMNS} blank={blank} addLabel="Add item" />
        <Totals rows={[]} grand={["Total before PPN", total]} />
      </Section>
      <Section title="Note"><Textarea {...bind("notes")} rows={2} aria-label="Note" /></Section>
    </RecordPage>
  );
}
