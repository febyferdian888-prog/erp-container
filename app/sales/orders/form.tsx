"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Ban, CheckCheck, RotateCcw } from "lucide-react";
import { useCanEdit } from "@/components/permissions";
import { CustomerPicker } from "@/components/pickers";
import { Field, Lines, Loaded, OrderSteps, RecordPage, Section, Totals, Value, type LineColumn } from "@/components/record";
import { FlowNotes, useFlow } from "@/components/record/flow";
import { StockCheck, useOrderStock } from "@/components/record/stock-check";
import { amountColumn, lineTrouble, nameColumn, newPriced, partColumn, priceColumn, pricedOf, quantityColumn, sumOf, unitColumn, type PricedGoods } from "@/components/record/goods";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Picker } from "@/components/ui/picker";
import { StatusBadge } from "@/components/ui/status-badge";
import { billedOf, billingFrom, BILLING, dpAmount, INVOICE_KIND, isAdvance, nextKind, type Billing, type InvoiceKind } from "@/lib/billing";
import { ask } from "@/lib/dialog";
import { isoDate, nominal, rupiah, tanggal } from "@/lib/format";
import { computeInvoiceMoney } from "@/lib/invoice-money";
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
  quotationId: string | null;
  quotation: { id: string; number: string } | null;
  /** Null on orders from before the current process. */
  flow: number | null;
  spmkNumber: string | null;
  spmkDate: string | null;
  notes: string | null;
  items: Item[];
  /** The BASTP that closes an order of services. */
  handovers: { id: string; number: string; status: string }[];
  purchaseRequests: { id: string; requestNumber: string; status: string }[];
  deliveries: { status: string }[];
  billing: Billing;
  dpPercent: string | null;
  /** Left out for people who do not see selling prices. */
  invoices?: OrderInvoice[];
  progress: { key: string; label: string; service?: boolean };
}

interface OrderInvoice {
  id: string;
  invoiceNumber: string;
  kind: InvoiceKind;
  status: string;
  totalAmount: string;
  grandTotal: string;
  paidAmount: string;
  pphAmount: string;
  dueDate: string | null;
}

const INVOICES: LineColumn<OrderInvoice>[] = [
  { label: "Invoice", full: true, cell: (i) => <span className="cell block"><Link className="link" href={`/finance/invoices/${i.id}`}>{i.invoiceNumber}</Link></span> },
  { label: "Type", width: "150px", cell: (i) => <span className="cell block">{INVOICE_KIND[i.kind]}</span> },
  { label: "Before PPN (Rp)", width: "136px", num: true, cell: (i) => <span className="cell block">{nominal(Number(i.totalAmount))}</span> },
  { label: "Balance (Rp)", width: "136px", num: true, cell: (i) => <span className="cell block">{nominal(computeInvoiceMoney(i).balanceDue)}</span> },
  { label: "Status", width: "130px", cell: (i) => <span className="cell block"><StatusBadge kind="Invoice" status={i.status} /></span> },
];

interface QuotationRow {
  id: string;
  number: string;
  quotationDate: string;
  customerId: string;
  status: string;
  customer: { name: string };
}

interface Quotation {
  id: string;
  customerId: string;
  paymentTerms: string | null;
  items: Item[];
}

interface Line extends PricedGoods {
  /** Vendor POs point at this id, so it travels with the line. */
  id?: string;
  notes: string;
}

const blank = (): Line => ({ ...newPriced, notes: "" });
const COLUMNS = [partColumn<Line>(), nameColumn<Line>({ key: "notes", label: "Note" }), quantityColumn<Line>(), unitColumn<Line>(), priceColumn<Line>(), amountColumn<Line>()];
const fromQuotation = (q: Quotation) => ({ ...billingFrom(q.paymentTerms), customerId: q.customerId, lines: q.items.map((i): Line => ({ ...pricedOf(i), notes: "" })) });

export function SalesOrderForm({ id }: { id?: string }) {
  const quotationId = useSearchParams().get("quotationId");
  const record = useRecords<Order>(id ? `/api/sales-orders/${id}` : null);
  const quotation = useRecords<Quotation>(!id && quotationId ? `/api/quotations/${quotationId}` : null);
  return <Loaded of={[record, quotation]}>{() => <Sheet record={record.data} quotation={quotation.data} />}</Loaded>;
}

function Sheet({ record, quotation }: { record?: Order; quotation?: Quotation }) {
  const mayBuy = useCanEdit(["purchasing"]);
  const mayBill = useCanEdit(["finance", "sales"]);
  const mayShip = useCanEdit(["warehouse"]);
  const mayHandOver = useCanEdit(["sales", "operational"]);
  const service = !!record?.progress.service;
  const handover = record?.handovers[0];
  const old = !!record && record.flow === null;
  const planned = !record || record.status === "draft";
  const linking = !record || (!old && planned);
  const quotations = useChoices<QuotationRow>(linking ? "/api/quotations" : null);
  const flow = useFlow("SalesOrder", old ? undefined : record?.id);
  const stock = useOrderStock(old || planned ? undefined : record?.id);
  const form = useRecordForm({
    api: "/api/sales-orders",
    list: "/sales/orders",
    noun: "Sales Order",
    record,
    make: (o) => ({
      quotationId: quotation?.id ?? o?.quotationId ?? "",
      customerId: o?.customerId ?? "",
      poNumber: o?.poNumber ?? "",
      poDate: isoDate(o?.poDate ?? new Date()),
      deliveryDate: o?.deliveryDate ? isoDate(o.deliveryDate) : "",
      spmkNumber: o?.spmkNumber ?? "",
      spmkDate: o?.spmkDate ? isoDate(o.spmkDate) : "",
      notes: o?.notes ?? "",
      billing: (o?.billing ?? "delivery") as Billing,
      dpPercent: Number(o?.dpPercent ?? 0),
      lines: o ? o.items.map((i): Line => ({ ...pricedOf(i), id: i.id, notes: i.notes ?? "" })) : [blank()],
      ...(quotation && fromQuotation(quotation)),
    }),
    body: ({ lines, quotationId, ...d }) => ({ ...d, deliveryDate: d.deliveryDate || null, ...(linking ? { quotationId: quotationId || null } : {}), items: lines }),
    check: (d) => (!d.customerId ? "Choose the customer first." : lineTrouble(d.lines, { part: !record })),
  });
  const { draft, set, setError, bind, pick, num, act } = form;

  const copyQuotation = async (quotationId: string) => {
    set({ quotationId });
    // An order that was already typed in keeps its own lines; only the link is added.
    if (!quotationId || record) return;
    try {
      set(fromQuotation(await request<Quotation>(`/api/quotations/${quotationId}`)));
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  const cancelled = record?.status === "cancelled";
  const ready = !!stock.data?.lines.some((l) => l.ready > l.drafted);
  const shipped = !!record?.deliveries.some((d) => d.status !== "cancelled");
  const invoices = record?.invoices?.filter((i) => i.status !== "cancelled") ?? [];
  const billed = invoices.length > 0;
  const advance = !!record && isAdvance(record.billing);
  const bill = record && billedOf(record.billing, record.items, invoices);
  const held = !flow || flow.later.some((l) => l.rule === "order.payment");
  const step = record?.progress.key ?? "";
  const unbought = old && !cancelled && (step === "needs_purchasing" || step === "partial_purchasing");
  const buying = unbought && mayBuy;
  const total = sumOf(draft.lines);
  const next = record && record.billing === "staged" ? nextKind(record, invoices, step === "waiting_invoice") : "full";
  const mayInvoice = !old && !planned && mayBill && !!record?.invoices && !bill?.closed && (advance || step === "waiting_invoice");

  const closeByHand = async () => {
    const yes = await ask({
      title: "Mark this order as complete?",
      text: old ? "For non-PKP customers who have paid in full without a delivery order and invoice. The order goes straight to complete." : "For non-PKP customers who do not need an invoice. The customer has signed for everything, so the order goes straight to complete.",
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
      notices={unbought ? <p className="note" data-tone="warning"><span>{step === "needs_purchasing" ? "There is no vendor PO for these goods yet." : "Some of these goods are not on a vendor PO yet."}{billed && " The customer already has the invoice."} This order is on the Procurement list.</span></p> : record && !old && !cancelled && <FlowNotes state={flow} ahead={!planned} only={planned ? ["order.quotation"] : service ? ["order.delivery"] : advance ? ["order.payment", "order.goods"] : billed ? [] : ["order.goods"]} />}
      follow={record && !cancelled && (
        <>
          {service && !planned && (handover ? handover.status === "draft" && <Button asChild><Link href={`/sales/handovers/${handover.id}`}>Open BASTP</Link></Button> : mayHandOver && <Button asChild variant={mayInvoice ? "outline" : "default"}><Link href={`/sales/handovers/new?soId=${record.id}`}>Create BASTP</Link></Button>)}
          {!old && !planned && mayShip && ready && !held && <Button asChild><Link href={`/sales/delivery/new?soId=${record.id}`}>Create delivery order</Link></Button>}
          {mayInvoice && <Button asChild variant={next === "term" ? "outline" : "default"}><Link href={`/finance/invoices/new?soId=${record.id}${next === "full" ? "" : `&kind=${next}`}`}>{next === "full" ? "Create invoice" : `Create ${INVOICE_KIND[next].toLowerCase()}${next === "dp" ? " invoice" : ""}`}</Link></Button>}
          {old && !billed && mayBill && step !== "done" && <Button asChild variant={step === "waiting_invoice" ? "default" : "outline"}><Link href={`/finance/invoices/new?soId=${record.id}`}>Create invoice</Link></Button>}
        </>
      )}
      actions={record && !cancelled && (
        <>
          {!old && planned && <Button type="button" disabled={!!form.busy} onClick={() => act({ status: "confirmed" }, draft.billing === "cbd" ? "Order confirmed, the invoice can be made now" : service ? "Order confirmed, make the BASTP once the work is finished" : "Order confirmed, Warehouse can check the stock")}>Confirm order</Button>}
          {buying && <Button asChild><Link href={`/supply-chain/purchase-orders/new?soId=${record.id}`}>Create vendor PO</Link></Button>}
          {old && !shipped && step !== "done" && <Button asChild variant={buying ? "outline" : "default"}><Link href={`/sales/delivery/new?soId=${record.id}`}>Create delivery order</Link></Button>}
        </>
      )}
      menu={record && [
        ...((old ? !shipped && !billed && !cancelled && step !== "done" : step === "waiting_invoice" && !billed) ? [{ label: "Mark as complete (non-PKP)", icon: CheckCheck, onSelect: closeByHand, edits: true }] : []),
        cancelled
          ? { label: "Reactivate", icon: RotateCcw, onSelect: () => act({ status: old ? "confirmed" : "draft" }, old ? "Order active again" : "Order returned to draft"), edits: true }
          : { label: "Cancel order", icon: Ban, onSelect: cancel, edits: true },
      ]}
      remove={record && { rule: REMOVAL.SalesOrder, row: record }}
    >
      <Section fields>
        {linking ? (
          <Field label="Quotation" hint={record ? "The quotation the customer accepted with this PO." : "The customer and items are copied automatically."} wide>
            <Picker
              value={draft.quotationId}
              onChange={copyQuotation}
              choices={quotations.data?.filter((q) => (q.status === "accepted" || q.status === "sent" || q.id === draft.quotationId) && (!record || q.customerId === draft.customerId)).map((q) => ({ value: q.id, label: q.number, note: `${q.customer.name}, ${tanggal(q.quotationDate)}` }))}
              error={quotations.error}
              onRetry={quotations.reload}
              placeholder="Search quotation number"
            />
          </Field>
        ) : record.quotation && <Value label="Quotation"><Link className="link" href={`/sales/quotations/${record.quotation.id}`}>{record.quotation.number}</Link></Value>}
        <Field label="Customer" required><CustomerPicker {...pick("customerId")} known={record?.customer.name} /></Field>
        <Field label="Customer PO" required hint={record ? undefined : "The PO file can be attached after saving."}><Input {...bind("poNumber")} placeholder="PO number from the customer" /></Field>
        <Field label="PO date" required><Input {...bind("poDate")} type="date" /></Field>
        <Field label="Requested arrival"><Input {...bind("deliveryDate")} type="date" /></Field>
        {!old && <Field label="SPMK number" hint="For services: the customer's instruction to start the work."><Input {...bind("spmkNumber")} /></Field>}
        {!old && <Field label="SPMK date"><Input {...bind("spmkDate")} type="date" /></Field>}
        {!old && (
          <Field label="Billing" required hint={billed ? "Fixed, because this order already has an invoice." : BILLING[draft.billing].note}>
            <Picker value={draft.billing} onChange={(billing) => billing && set({ billing: billing as Billing })} choices={Object.entries(BILLING).map(([value, b]) => ({ value, label: b.label }))} disabled={billed} />
          </Field>
        )}
        {!old && draft.billing === "staged" && (
          <Field label="Down payment (%)" hint={draft.dpPercent > 0 ? `${rupiah(dpAmount({ dpPercent: draft.dpPercent, items: draft.lines }))} before PPN. Goods leave after it is paid.` : "Leave at 0 if the customer pays in progress payments only."}>
            <NumberInput {...num("dpPercent")} max={99} readOnly={billed} />
          </Field>
        )}
      </Section>
      <Section title="Items ordered">
        <Lines label="Items ordered" lines={draft.lines} onChange={(lines) => set({ lines })} columns={COLUMNS} blank={blank} addLabel="Add item" />
        <Totals rows={[]} grand={["Total before PPN", total]} />
      </Section>
      {bill && advance && (billed || bill.total > 0) && !!record?.invoices && (
        <Section title="Invoices" note={bill.closed ? undefined : billed ? `${rupiah(bill.left)} before PPN is still to be invoiced.` : "Nothing has been invoiced yet."}>
          {billed && <Lines label="Invoices" lines={invoices} columns={INVOICES} />}
        </Section>
      )}
      {handover && <Section title="BASTP"><p className="field-row"><Link className="link" href={`/sales/handovers/${handover.id}`}>{handover.number}</Link><StatusBadge kind="WorkHandover" status={handover.status} /></p></Section>}
      {record && !cancelled && <StockCheck id={record.id} stock={stock.data} />}
      {!!record?.purchaseRequests.length && <Section title="Purchase Requests"><ul className="picks">{record.purchaseRequests.map((r) => <li key={r.id} className="field-row"><Link className="link" href={`/supply-chain/purchase-requests/${r.id}`}>{r.requestNumber}</Link><StatusBadge kind="PurchaseRequest" status={r.status} /></li>)}</ul></Section>}
      <Section title="Note"><Textarea {...bind("notes")} rows={2} aria-label="Note" /></Section>
    </RecordPage>
  );
}
