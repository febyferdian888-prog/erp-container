"use client";

import { useState } from "react";
import Link from "next/link";
import { useCanEdit } from "@/components/permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/status-badge";
import { Tabs } from "@/components/ui/tabs";
import { ActButton, Fact, GoodsList, joined, useWorkTab, WorkList, WorkPage } from "@/components/work";
import type { InvoiceKind } from "@/lib/billing";
import { ask, askText } from "@/lib/dialog";
import { counted, dueText, isoDate, rupiah, rupiahShort, tanggal } from "@/lib/format";
import { change, useRecords } from "@/lib/records";

interface Good { description: string; quantity: number; unit: string | null }
interface Quote { id: string; number: string; status: string; customerName: string; quotationDate: string; expiryDate: string; expired: boolean; ageDays: number; salesPic: string | null; nextFollowUpAt: string | null; followUpOverdue: boolean; value: number; items: Good[] }
interface Shipment {
  /** Services only: a BASTP closes it, not a delivery order. */
  service: boolean;
  current: boolean;
  ready: boolean; id: string; soNumber: string; customerPoNumber: string; customerName: string; deliveryDate: string | null; late: boolean; stage: string; hasDelivery: boolean; debtAt: string | null; debtNote: string | null; lines: { description: string; partNumber: string | null; unit: string | null; ordered: number; delivered: number; remaining: number }[] }
interface Billable {
  kind: InvoiceKind;
  signed: boolean; id: string; soNumber: string; customerPoNumber: string; customerName: string; value: number; deliveredShare: number; stage: string; poDate: string; items: Good[] }

interface Work {
  quotations: Quote[]; quotationValue: number;
  delivery: Shipment[]; deliveryItems: number;
  debt: Shipment[]; debtItems: number;
  invoicing: Billable[]; invoicingValue: number;
}

const TABS = ["quote", "delivery", "debt", "invoice"] as const;

export default function SalesDesk() {
  const { data, error, reload } = useRecords<Work>("/api/sales/outstanding");
  const [tab, setTab] = useWorkTab(TABS, [data?.quotations.length, data?.delivery.length, data?.debt.length, data?.invoicing.length]);
  const mayEdit = useCanEdit(["sales"]);
  const mayInvoice = useCanEdit(["sales", "finance"]);

  const stale = data?.quotations.filter((q) => q.followUpOverdue).length ?? 0;
  const late = data?.delivery.filter((d) => d.late).length ?? 0;
  const source = <T,>(rows: T[] | undefined) => ({ data: rows, error, reload });

  return (
    <WorkPage
      title="Sales workspace"
      tools={mayEdit && (
        <>
          <Button asChild variant="outline"><Link href="/sales/rfq/new">New RFQ</Link></Button>
          <Button asChild><Link href="/sales/quotations/new">New quotation</Link></Button>
        </>
      )}
    >
      <Tabs
        cards
        label="Sales tasks"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "quote", label: "Quotations awaiting an answer", count: data?.quotations.length, sub: data && <>{rupiahShort(data.quotationValue)}{stale > 0 && <Late>{stale} follow-ups missed</Late>}</> },
          { key: "delivery", label: "Not fully delivered", count: data?.delivery.length, sub: data && <>{counted(data.deliveryItems, "item")}{late > 0 && <Late>{late} past the delivery date</Late>}</> },
          { key: "debt", label: "Back orders", count: data?.debt.length, sub: data && `${counted(data.debtItems, "item")}` },
          { key: "invoice", label: "Not invoiced", count: data?.invoicing.length, sub: data && rupiahShort(data.invoicingValue) },
        ]}
      >
        {tab === "quote" && (
          <WorkList
            title="Quotations without a Sales Order"
            of={source(data?.quotations)}
            keyOf={(q) => q.id}
            search={(q) => [q.number, q.customerName, q.salesPic, ...q.items.map((i) => i.description)]}
            hint="Search number, customer, or item"
            empty={{ title: "No quotations are waiting", text: "Quotations appear here once marked as sent, and leave as soon as their Sales Order is created." }}
          >
            {(q) => <QuoteRow quote={q} mayEdit={mayEdit} />}
          </WorkList>
        )}
        {tab === "delivery" && (
          <WorkList
            title="Items not yet with the customer"
            note="What you see is the remaining quantity, less existing delivery orders. Services stay here until their BASTP is made."
            of={source(data?.delivery)}
            keyOf={(d) => d.id}
            search={shipmentText}
            hint="Search number, customer, or item"
            empty={{ title: "All orders have been delivered", text: "Sales Orders appear here until every item is on a delivery order." }}
          >
            {(d) => <ShipmentRow order={d} mayEdit={mayEdit} />}
          </WorkList>
        )}
        {tab === "debt" && (
          <WorkList
            title="Remaining items still to be delivered"
            note="Orders that are mostly delivered but still missing a few items."
            of={source(data?.debt)}
            keyOf={(d) => d.id}
            search={shipmentText}
            hint="Search number, customer, or item"
            empty={{ title: "No back orders", text: "Mark an order as a back order from the Not fully delivered tab when items are short and will follow." }}
          >
            {(d) => <ShipmentRow order={d} mayEdit={mayEdit} />}
          </WorkList>
        )}
        {tab === "invoice" && (
          <WorkList
            title="Orders without an invoice"
            note={mayInvoice ? "Sorted by most delivered. Values before PPN." : "Sorted by most delivered. Values before PPN. Sales or Finance creates the invoices."}
            of={source(data?.invoicing)}
            keyOf={(o) => o.id}
            search={(o) => [o.soNumber, o.customerPoNumber, o.customerName, ...o.items.map((i) => i.description)]}
            hint="Search number, customer, or item"
            empty={{ title: "All orders have been invoiced", text: "Sales Orders appear here until their invoice is created." }}
          >
            {(o) => (
              <>
                <div className="min-w-0">
                  <p className="task-title"><Link className="link" href={`/sales/orders/${o.id}`}>{o.soNumber}</Link> {o.customerName} <Badge>{o.stage}</Badge></p>
                  <p className="task-meta">Customer PO {o.customerPoNumber}, {tanggal(o.poDate)}</p>
                  <GoodsList items={o.items} />
                </div>
                <Fact value={rupiah(o.value)} note={o.deliveredShare > 0 ? `${o.deliveredShare}% delivered` : "Nothing delivered yet"} />
                {mayInvoice && o.signed && <div className="task-side"><Button asChild size="sm" variant="soft"><Link href={`/finance/invoices/new?soId=${o.id}${o.kind === "full" ? "" : `&kind=${o.kind}`}`}>{o.kind === "dp" ? "Create down payment invoice" : o.kind === "final" ? "Create final invoice" : "Create invoice"}</Link></Button></div>}
              </>
            )}
          </WorkList>
        )}
      </Tabs>
    </WorkPage>
  );
}

const Late = ({ children }: { children: React.ReactNode }) => <span className="count-late">{children}</span>;

const shipmentText = (d: Shipment) => [d.soNumber, d.customerPoNumber, d.customerName, d.debtNote, ...d.lines.flatMap((l) => [l.partNumber, l.description])];

function QuoteRow({ quote: q, mayEdit }: { quote: Quote; mayEdit: boolean }) {
  const [planning, setPlanning] = useState(false);
  const [date, setDate] = useState("");

  const plan = async () => {
    if (await change(`/api/sales/pipeline/${q.id}`, "PATCH", { nextFollowUpAt: date || null }, date ? `${q.number} follow-up scheduled for ${tanggal(date)}` : `${q.number} follow-up date cleared`)) setPlanning(false);
  };

  return (
    <>
      <div className="min-w-0">
        <p className="task-title">
          <Link className="link" href={`/sales/quotations/${q.id}`}>{q.number}</Link> {q.customerName}{" "}
          {q.status === "accepted" && <Badge tone="success">Accepted, no Sales Order yet</Badge>}{" "}
          {q.followUpOverdue && <Badge tone="danger">Follow-up missed</Badge>}{" "}
          {q.expired && q.status !== "accepted" && <Badge tone="warning">Expired</Badge>}
        </p>
        <p className="task-meta">{joined(`Valid until ${tanggal(q.expiryDate)}`, q.salesPic && `PIC ${q.salesPic}`, q.nextFollowUpAt ? `follow-up ${tanggal(q.nextFollowUpAt)}` : "no follow-up scheduled")}</p>
        <GoodsList items={q.items} />
      </div>
      <Fact value={rupiah(q.value)} note={q.ageDays > 0 ? `quoted ${counted(q.ageDays, "day")} ago` : "Quoted today"} />
      {mayEdit && (
        <div className="task-side">
          {!planning && <Button type="button" size="sm" variant="outline" onClick={() => { setDate(q.nextFollowUpAt ? isoDate(q.nextFollowUpAt) : ""); setPlanning(true); }}>Schedule follow-up</Button>}
          <Button asChild size="sm" variant="soft"><Link href={`/sales/orders/new?quotationId=${q.id}`}>Create Sales Order</Link></Button>
        </div>
      )}
      {planning && (
        <form className="task-extra task-form" onSubmit={(e) => { e.preventDefault(); void plan(); }}>
          <label>Next follow-up<Input type="date" value={date} autoFocus onChange={(e) => setDate(e.target.value)} /></label>
          <Button type="submit" size="sm">Save date</Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setPlanning(false)}>Cancel</Button>
        </form>
      )}
    </>
  );
}

function ShipmentRow({ order: d, mayEdit }: { order: Shipment; mayEdit: boolean }) {
  const mayShip = useCanEdit(["warehouse"]);
  const owe = async () => {
    const note = await askText({
      title: `Mark ${d.soNumber} as a back order?`,
      text: "Its remaining items move to the Back orders tab and stay recorded until delivered.",
      confirm: "Mark as back order",
      input: { label: "Reason", placeholder: "Short 1 pc in stock, will follow next week" },
    });
    if (note !== null) await change(`/api/sales-orders/${d.id}/delivery-debt`, "POST", { action: "acknowledge", note }, `${d.soNumber} marked as a back order`);
  };
  const clear = async () => {
    if (await ask({ title: `Remove the back order mark from ${d.soNumber}?`, text: "The order returns to the Not fully delivered tab, and the reason is deleted.", confirm: "Remove mark" })) {
      await change(`/api/sales-orders/${d.id}/delivery-debt`, "POST", { action: "clear" }, `${d.soNumber} is back in the undelivered list`);
    }
  };

  return (
    <>
      <div className="min-w-0">
        <p className="task-title"><Link className="link" href={`/sales/orders/${d.id}`}>{d.soNumber}</Link> {d.customerName} <Badge>{d.stage}</Badge></p>
        <p className="task-meta">Customer PO {d.customerPoNumber}</p>
        {d.debtNote && <p className="task-meta">Reason: {d.debtNote}{d.debtAt && ` (${tanggal(d.debtAt)})`}</p>}
        <GoodsList items={d.lines.map((l) => ({ code: l.partNumber, description: l.description, quantity: l.remaining, unit: l.unit, note: l.delivered > 0 ? `of ${l.ordered}` : undefined }))} />
      </div>
      <Fact value={d.deliveryDate ? tanggal(d.deliveryDate) : "No date"} note={d.deliveryDate ? dueText(d.deliveryDate) : "No delivery date set"} tone={d.late ? "danger" : undefined} />
      {mayEdit && (
        <div className="task-side">
          {d.debtAt
            ? <ActButton variant="outline" act={clear}>Remove mark</ActButton>
            : d.hasDelivery && <ActButton variant="outline" act={owe}>Back order</ActButton>}
          {d.service && <Button asChild size="sm" variant="soft"><Link href={`/sales/handovers/new?soId=${d.id}`}>Create BASTP</Link></Button>}
          {mayShip && (!d.current || d.ready) && <Button asChild size="sm" variant="soft"><Link href={`/sales/delivery/new?soId=${d.id}`}>Create delivery order</Link></Button>}
        </div>
      )}
    </>
  );
}
