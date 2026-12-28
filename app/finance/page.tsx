"use client";

import { useState } from "react";
import Link from "next/link";
import { useCanEdit } from "@/components/permissions";
import { Files } from "@/components/record";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/status-badge";
import { Tabs } from "@/components/ui/tabs";
import { ActButton, Fact, joined, useWorkTab, WorkList, WorkPage } from "@/components/work";
import { approveMismatch, revokeMismatch } from "@/lib/bill-match";
import { counted, dueText, rupiah, rupiahShort, tanggal } from "@/lib/format";
import { METHOD, word } from "@/lib/labels";
import { decideReport, type PaymentReport } from "@/lib/payment-report";
import { useRecords } from "@/lib/records";
import { FollowUp, type Receivable } from "./collections/follow-up";

interface VendorBill {
  id: string;
  billNumber: string;
  kind: string;
  vendorName: string;
  vendorInvoiceNumber: string | null;
  dueDate: string | null;
  overdue: boolean;
  paidAmount: number;
  outstanding: number;
  poId: string | null;
  poNumber: string | null;
  soNumbers: string[];
  attachmentId: string | null;
  match: { status: string; note: string; overridden: boolean; overrideBy: string | null; overrideNote: string | null; blocked: boolean } | null;
}

interface Work {
  vendorBills: VendorBill[];
  vendorBillTotal: number;
  vendorBillOverdueCount: number;
}

interface Late extends Receivable {
  collectionsPic: string | null;
  lastFollowUpNote: string | null;
  promise: { date: string | null; amount: number | null } | null;
}

const TABS = ["bills", "reports", "overdue"] as const;

export default function FinanceDesk() {
  const tasks = useRecords<Work>("/api/finance/tasks");
  const reports = useRecords<PaymentReport[]>("/api/payment-reports?status=pending");
  const late = useRecords<{ rows: Late[]; filters: { pics: string[] } }>("/api/finance/collections?state=overdue");
  const [open, setOpen] = useState<string | null>(null);
  const mayEdit = useCanEdit(["finance"]);
  const work = tasks.data;
  const [tab, setTab] = useWorkTab(TABS, [work?.vendorBills.length, reports.data?.length, late.data?.rows.length]);
  const chased = late.data?.rows.find((r) => r.id === open);
  const sum = (values: number[] | undefined) => values?.reduce((s, v) => s + v, 0) ?? 0;

  return (
    <WorkPage
      title="Finance workspace"
      tools={mayEdit && (
        <>
          <Button asChild variant="outline"><Link href="/finance/kwitansi/new">New receipt</Link></Button>
          <Button asChild><Link href="/finance/invoices/new">New invoice</Link></Button>
        </>
      )}
    >
      <Tabs
        cards
        label="Finance tasks"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "bills", label: "Unpaid vendor bills", count: work?.vendorBills.length, sub: work && <>{rupiahShort(work.vendorBillTotal)}{work.vendorBillOverdueCount > 0 && <span className="count-late">{work.vendorBillOverdueCount} overdue</span>}</> },
          { key: "reports", label: "Payment reports to check", count: reports.data?.length, sub: reports.data && rupiahShort(sum(reports.data.map((r) => r.amount))) },
          { key: "overdue", label: "Overdue invoices", count: late.data?.rows.length, sub: late.data && rupiahShort(sum(late.data.rows.map((r) => r.balanceDue))) },
        ]}
      >
        {tab === "bills" && (
          <WorkList
            title="Vendor bills to pay"
            note="Sorted by earliest due date. Amounts include PPN, less what has been paid."
            of={{ data: work?.vendorBills, error: tasks.error, reload: tasks.reload }}
            keyOf={(b) => b.id}
            search={(b) => [b.billNumber, b.vendorName, b.vendorInvoiceNumber, b.poNumber, ...b.soNumbers]}
            hint="Search number, vendor, or PO"
            empty={{ title: "No vendor bills are waiting", text: "Bills appear here after procurement records what vendors have sent." }}
          >
            {(b) => <BillRow bill={b} mayPay={mayEdit} />}
          </WorkList>
        )}
        {tab === "reports" && (
          <WorkList
            title="Payments reported by sales"
            note="Match them with the bank statement. A receipt is created only after you confirm the money has arrived."
            of={reports}
            keyOf={(r) => r.id}
            search={(r) => [r.invoiceNumber, r.customerName, r.reportedByName, r.notes]}
            hint="Search invoice or customer"
            empty={{ title: "No reports are waiting", text: "Reports appear here when sales hears that a customer has paid." }}
          >
            {(r) => (
              <>
                <div className="min-w-0">
                  <p className="task-title"><Link className="link" href={`/finance/invoices/${r.invoiceId}`}>{r.invoiceNumber}</Link> {r.customerName}</p>
                  <p className="task-meta">{joined(word(METHOD, r.method), tanggal(r.paidDate), r.reportedByName && `reported by ${r.reportedByName}`)}</p>
                  {r.notes && <p className="task-meta">{r.notes}</p>}
                </div>
                <Fact value={rupiah(r.amount)} />
                {mayEdit && (
                  <div className="task-side">
                    <ActButton variant="outline" act={() => decideReport(r, "rejected")}>Reject</ActButton>
                    <ActButton act={() => decideReport(r, "approved")}>Money received</ActButton>
                  </div>
                )}
                <details className="task-extra"><summary>Proof of transfer</summary><Files type="PaymentReport" id={r.id} canEdit={false} /></details>
              </>
            )}
          </WorkList>
        )}
        {tab === "overdue" && (
          <WorkList
            title="Overdue customer invoices"
            note="Sorted by longest overdue."
            tools={<Button asChild size="sm" variant="outline"><Link href="/finance/collections">Open Collections</Link></Button>}
            of={{ data: late.data?.rows, error: late.error, reload: late.reload }}
            keyOf={(i) => i.id}
            search={(i) => [i.invoiceNumber, i.customerName, i.collectionsPic]}
            hint="Search invoice or customer"
            empty={{ title: "No overdue invoices", text: "Invoices appear here the day after their due date passes unpaid." }}
          >
            {(i) => (
              <>
                <div className="min-w-0">
                  <p className="task-title"><Link className="link" href={`/finance/invoices/${i.id}`}>{i.invoiceNumber}</Link> {i.customerName}</p>
                  <p className="task-meta">{joined(`Due ${tanggal(i.dueDate)}`, i.collectionsPic ? `PIC ${i.collectionsPic}` : "no collections PIC", i.promise?.date && `promised to pay ${tanggal(i.promise.date)}`)}</p>
                  {i.lastFollowUpNote && <p className="task-meta">Last note: {i.lastFollowUpNote}</p>}
                </div>
                <Fact value={rupiah(i.balanceDue)} note={`${counted(i.daysOverdue, "day")} late`} tone="danger" />
                <div className="task-side">
                  <Button type="button" size="sm" variant="outline" onClick={() => setOpen(i.id)}>Follow up</Button>
                  {mayEdit && <Button asChild size="sm" variant="soft"><Link href={`/finance/kwitansi/new?invoiceId=${i.id}`}>Record payment</Link></Button>}
                </div>
              </>
            )}
          </WorkList>
        )}
      </Tabs>
      {chased && <FollowUp of={chased} people={late.data?.filters.pics ?? []} onClose={() => setOpen(null)} />}
    </WorkPage>
  );
}

function BillRow({ bill: b, mayPay }: { bill: VendorBill; mayPay: boolean }) {
  const m = b.match;
  const differs = m?.status === "variance" || m?.status === "not_received";
  const target = { id: b.id, billNumber: b.billNumber, matchNote: m?.note };

  return (
    <>
      <div className="min-w-0">
        <p className="task-title">
          <Link className="link" href={`/supply-chain/bills/${b.id}`}>{b.billNumber}</Link> {b.vendorName}{" "}
          {b.kind === "down_payment" && <Badge tone="info">Down payment (DP)</Badge>}{" "}
          {m?.status === "matched" && <Badge tone="success">Matches PO</Badge>}
          {m?.blocked && <Badge tone="warning">{m.status === "not_received" ? "Goods not received" : "Differs from PO"}</Badge>}
          {differs && m.overridden && <Badge tone="info">Difference approved</Badge>}
        </p>
        <p className="task-meta">
          <span>
            {b.vendorInvoiceNumber ? `Vendor invoice ${b.vendorInvoiceNumber}` : "No vendor invoice number"}
            {b.poId && <>, PO <Link className="link" href={`/supply-chain/purchase-orders/${b.poId}`}>{b.poNumber}</Link></>}
            {b.soNumbers.length > 0 && `, for ${b.soNumbers.join(", ")}`}
            {b.paidAmount > 0 && `, ${rupiah(b.paidAmount)} already paid`}
          </span>
        </p>
        {m?.blocked && <p className="task-meta">{m.note}</p>}
        {differs && m.overridden && <p className="task-meta">Approved {m.overrideBy}: {m.overrideNote}</p>}
      </div>
      <Fact value={rupiah(b.outstanding)} note={b.dueDate ? `${dueText(b.dueDate)}, ${tanggal(b.dueDate)}` : "No due date"} tone={b.overdue ? "danger" : undefined} />
      <div className="task-side">
        {b.attachmentId && <Button asChild size="sm" variant="ghost"><a href={`/api/attachments/${b.attachmentId}`} target="_blank" rel="noopener noreferrer">Documents</a></Button>}
        {mayPay && differs && m.overridden && <ActButton variant="outline" act={() => revokeMismatch(target)}>Revoke approval</ActButton>}
        {mayPay && (m?.blocked
          ? <ActButton variant="outline" act={() => approveMismatch(target)}>Approve difference</ActButton>
          : <Button asChild size="sm" variant="soft"><Link href={`/supply-chain/vendor-payments/new?billId=${b.id}`}>Pay</Link></Button>)}
      </div>
    </>
  );
}
