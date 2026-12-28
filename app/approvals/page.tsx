"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs } from "@/components/ui/tabs";
import { ActButton, Fact, GoodsList, joined, useParam, WorkList, WorkPage } from "@/components/work";
import { decide } from "@/components/record/decide";
import { rupiah, tanggal } from "@/lib/format";
import { useRecords } from "@/lib/records";

const KIND = {
  PurchaseOrder: { label: "Purchase Order", href: "/supply-chain/purchase-orders", api: "/api/purchase-orders" },
  Quotation: { label: "Quotation", href: "/sales/quotations", api: "/api/quotations" },
};

interface Request {
  id: string;
  referenceType: keyof typeof KIND;
  referenceId: string;
  approverRole: string | null;
  documentLabel: string | null;
  status: "pending" | "approved" | "rejected";
  canDecide: boolean;
  amount: number | null;
  notes: string | null;
  createdAt: string;
  approvedAt: string | null;
  requestedByName: string | null;
  approvedByName: string | null;
  partyName: string | null;
  items: { description: string; quantity: number; unit: string | null }[];
  salesOrders: { id: string; soNumber: string; customerPoNumber: string; customerName: string }[];
}

interface Answer {
  thresholds: Record<keyof typeof KIND, number>;
  approvals: Request[];
}

const nameOf = (r: Request) => r.documentLabel ?? KIND[r.referenceType].label;
const words = (r: Request) => [r.documentLabel, r.partyName, r.requestedByName, ...r.salesOrders.flatMap((so) => [so.soNumber, so.customerPoNumber, so.customerName]), ...r.items.map((i) => i.description)];

export default function ApprovalsPage() {
  const [tab, setTab] = useParam("tab", ["pending", "history"]);
  const pending = useRecords<Answer>("/api/approvals?status=pending");
  const all = useRecords<Answer>(tab === "history" ? "/api/approvals?status=all" : null);
  const limits = pending.data?.thresholds;
  const waiting = pending.data?.approvals ?? [];

  return (
    <WorkPage
      title="Approvals"
      sub={limits && `Purchase Orders from ${rupiah(limits.PurchaseOrder)} and quotations from ${rupiah(limits.Quotation)} must be approved before they can be sent.`}
    >
      <Tabs
        label="Approval requests"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "pending", label: "Waiting for a decision", count: pending.data?.approvals.length },
          { key: "history", label: "History" },
        ]}
      >
        {tab === "pending" ? (
          <WorkList
            title="Waiting for a decision"
            note={waiting.some((r) => !r.canDecide) && "Requests without buttons are waiting for another role. Only the role named on the request, or an Admin, can decide."}
            of={{ ...pending, data: pending.data?.approvals }}
            keyOf={(r) => r.id}
            search={words}
            hint="Search document, vendor, customer, or item"
            empty={{ title: "Nothing is waiting for approval", text: "Documents above the value limit appear here as soon as their author requests approval." }}
          >
            {(r) => (
              <>
                <div className="min-w-0">
                  <DocumentLine of={r} />
                  <p className="task-meta">{joined(KIND[r.referenceType].label, r.requestedByName && `requested by ${r.requestedByName}`, r.approverRole && `waiting for ${r.approverRole}`)}</p>
                  {r.salesOrders.map((so) => (
                    <p key={so.id} className="task-meta"><span>For <Link className="link" href={`/sales/orders/${so.id}`}>{so.soNumber}</Link>, {so.customerName}, PO {so.customerPoNumber}</span></p>
                  ))}
                  {r.referenceType === "PurchaseOrder" && !r.salesOrders.length && <p className="task-meta">Stock purchase, not tied to a Sales Order</p>}
                  <GoodsList items={r.items} />
                </div>
                <Fact value={r.amount === null ? "No value" : rupiah(r.amount)} note={`Requested ${tanggal(r.createdAt)}`} />
                <div className="task-side">
                  <Button asChild size="sm" variant="ghost"><a href={`${KIND[r.referenceType].api}/${r.referenceId}/pdf`} target="_blank" rel="noreferrer">View PDF</a></Button>
                  {r.canDecide && (
                    <>
                      <ActButton variant="outline" act={() => decide({ ...r, label: nameOf(r) }, "rejected")}>Reject</ActButton>
                      <ActButton act={() => decide({ ...r, label: nameOf(r) }, "approved")}>Approve</ActButton>
                    </>
                  )}
                </div>
              </>
            )}
          </WorkList>
        ) : (
          <WorkList
            title="Already decided"
            note="From the last 200 requests."
            of={{ ...all, data: all.data?.approvals.filter((r) => r.status !== "pending") }}
            keyOf={(r) => r.id}
            search={(r) => [...words(r), r.approvedByName, r.notes]}
            hint="Search document, vendor, or note"
            empty={{ title: "No decisions yet", text: "Approvals and rejections are kept here with their notes." }}
          >
            {(r) => (
              <>
                <div className="min-w-0">
                  <DocumentLine of={r}><StatusBadge kind="Approval" status={r.status} /></DocumentLine>
                  <p className="task-meta">{joined(KIND[r.referenceType].label, r.approverRole && `${r.approverRole} stage`, r.requestedByName && `requested by ${r.requestedByName}`)}</p>
                  {r.notes && <p className="task-meta">Note: {r.notes}</p>}
                </div>
                <Fact value={r.amount === null ? "No value" : rupiah(r.amount)} note={joined(r.approvedByName, r.approvedAt && tanggal(r.approvedAt))} />
              </>
            )}
          </WorkList>
        )}
      </Tabs>
    </WorkPage>
  );
}

function DocumentLine({ of, children }: { of: Request; children?: React.ReactNode }) {
  return <p className="task-title"><Link className="link" href={`${KIND[of.referenceType].href}/${of.referenceId}`}>{nameOf(of)}</Link> {of.partyName} {children}</p>;
}
