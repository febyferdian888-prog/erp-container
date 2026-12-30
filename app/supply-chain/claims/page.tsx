"use client";

import Link from "next/link";
import { ClaimActions } from "@/components/claim-actions";
import { StatusBadge } from "@/components/ui/status-badge";
import { Fact, GoodsList, useParam, WorkList, WorkPage } from "@/components/work";
import { Tabs } from "@/components/ui/tabs";
import { tanggal } from "@/lib/format";
import { useRecords } from "@/lib/records";

interface Claim {
  id: string;
  claimNumber: string;
  status: string;
  reason: string | null;
  outcome: string | null;
  returnedAt: string | null;
  returnReference: string | null;
  resolutionNotes: string | null;
  resolvedAt: string | null;
  createdAt: string;
  supplier: { name: string };
  receipt: { id: string; number: string; date: string };
  order: { id: string; number: string };
  items: { id: string; description: string; quantity: number; unit: string | null; notes: string | null }[];
}

const OUTCOME: Record<string, string> = { replaced: "Replacement received", credited: "Credited by the vendor" };

export default function ClaimsPage() {
  const { data, error, reload } = useRecords<Claim[]>("/api/supplier-claims");
  const [tab, setTab] = useParam("tab", ["open", "closed"]);
  const open = data?.filter((c) => c.status === "open" || c.status === "returned");
  const closed = data?.filter((c) => c.status === "resolved" || c.status === "rejected");

  return (
    <WorkPage title="Vendor claims">
      <Tabs label="Vendor claims" value={tab} onChange={setTab} tabs={[{ key: "open", label: "Open", count: open?.length }, { key: "closed", label: "Closed", count: closed?.length }]}>
        <WorkList
          title={tab === "open" ? "Goods the vendor still has to make good" : "Closed claims"}
          of={{ data: tab === "open" ? open : closed, error, reload }}
          keyOf={(c) => c.id}
          search={(c) => [c.claimNumber, c.supplier.name, c.receipt.number, c.order.number, ...c.items.map((i) => i.description)]}
          hint="Search claim, vendor, or item"
          empty={tab === "open"
            ? { title: "No open claims", text: "A claim appears here when Warehouse rejects goods on a goods receipt." }
            : { title: "No closed claims", text: "Claims move here once the vendor has replaced, credited, or refused the goods." }}
        >
          {(c) => (
            <>
              <div className="min-w-0">
                <p className="task-title">{c.claimNumber} {c.supplier.name} <StatusBadge kind="SupplierClaim" status={c.status} /></p>
                <p className="task-meta"><span>From <Link className="link" href={`/supply-chain/goods-receipts/${c.receipt.id}`}>{c.receipt.number}</Link>, PO <Link className="link" href={`/supply-chain/purchase-orders/${c.order.id}`}>{c.order.number}</Link></span></p>
              </div>
              <Fact value={tanggal(c.resolvedAt ?? c.returnedAt ?? c.createdAt)} note={c.resolvedAt ? OUTCOME[c.outcome ?? ""] ?? "Closed" : c.returnedAt ? `Sent back${c.returnReference ? `, ${c.returnReference}` : ""}` : "Claim raised"} />
              <div className="task-extra">
                <GoodsList items={c.items.map((i) => ({ description: i.description, quantity: i.quantity, unit: i.unit, note: i.notes ?? undefined }))} />
                {c.resolutionNotes && <p className="task-meta">{c.resolutionNotes}</p>}
                <ClaimActions claim={c} />
              </div>
            </>
          )}
        </WorkList>
      </Tabs>
    </WorkPage>
  );
}
