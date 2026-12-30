"use client";

import Link from "next/link";
import { useCanEdit } from "@/components/permissions";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { useWorkTab, WorkPage } from "@/components/work";
import { isPast } from "@/lib/due";
import { useRecords } from "@/lib/records";
import { Arrivals, type Arrival } from "./arrivals";
import { Billing, type Unbilled } from "./billing";
import { Needs, type Bought, type Need } from "./needs";
import { NextSteps, type OpenOrder } from "./next-steps";
import { counted } from "@/lib/format";

interface Summary {
  invoicing: Unbilled[];
  invoicingItems: number;
  goods: Arrival[];
  goodsItems: number;
}

interface Claim { status: string }
interface Asked { id: string; status: string }
interface Requested { id: string; status: string; soId: string | null }

const TABS = ["order", "action", "goods", "billing"] as const;

export default function PurchasingDesk() {
  const needs = useRecords<Need[]>("/api/sales-orders/outstanding-items");
  const bought = useRecords<Bought[]>("/api/sales-orders/procurement-queue");
  const open = useRecords<OpenOrder[]>("/api/purchase-orders/queue");
  const summary = useRecords<Summary>("/api/purchase-orders/scm-summary");
  const claims = useRecords<Claim[]>("/api/supplier-claims");
  const prices = useRecords<Asked[]>("/api/price-inquiries");
  const requests = useRecords<Requested[]>("/api/purchase-requests");
  const mayEdit = useCanEdit(["purchasing"]);
  const mayReceive = useCanEdit(["warehouse"]);

  const orders = needs.data && new Set(needs.data.map((l) => l.soId)).size;
  const mine = open.data?.filter((o) => o.owner === "scm").length;
  const late = summary.data?.goods.filter((g) => isPast(g.deliveryDate)).length ?? 0;
  const { data: sum, error, reload } = summary;
  const [tab, setTab] = useWorkTab(TABS, [orders, open.data?.length, sum?.goods.length, sum?.invoicing.length]);

  return (
    <WorkPage
      title="Procurement workspace"
      tools={mayEdit && (
        <>
          <Button asChild variant="outline"><Link href="/supply-chain/price-inquiries/new">New price inquiry</Link></Button>
          <Button asChild><Link href="/supply-chain/purchase-orders/new">New Purchase Order</Link></Button>
        </>
      )}
    >
      <Waiting
        rows={[
          { count: requests.data?.filter((r) => r.status === "approved" && !r.soId).length ?? 0, text: "without a Sales Order, waiting for a PO", noun: "Purchase Request", href: "/supply-chain/purchase-requests?f=approved" },
          { count: prices.data?.filter((p) => p.status === "draft").length ?? 0, text: "waiting for you to ask vendors", noun: "price inquiry", nouns: "price inquiries", href: "/supply-chain/price-inquiries?f=draft" },
          { count: claims.data?.filter((c) => c.status === "open" || c.status === "returned").length ?? 0, text: "not settled yet", noun: "vendor claim", href: "/supply-chain/claims" },
        ]}
      />
      <Tabs
        cards
        label="Procurement tasks"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "order", label: "Sales Orders still to buy", count: orders, sub: needs.data && `${counted(needs.data.length, "item")}` },
          { key: "action", label: "Open Purchase Orders", count: open.data?.length, sub: open.data && (mine ? `${mine} waiting for you` : "All waiting for others") },
          { key: "goods", label: "Awaiting goods", count: sum?.goods.length, sub: sum && <>{counted(sum.goodsItems, "item")}{late > 0 && <span className="count-late">{late} past the delivery date</span>}</> },
          { key: "billing", label: "No vendor bill yet", count: sum?.invoicing.length, sub: sum && `${counted(sum.invoicingItems, "item")}` },
        ]}
      >
        {tab === "order" && <Needs of={needs} bought={bought.data ?? []} mayEdit={mayEdit} />}
        {tab === "action" && <NextSteps of={open} mayEdit={mayEdit} />}
        {tab === "goods" && <Arrivals of={{ data: sum?.goods, error, reload }} mayEdit={mayReceive} />}
        {tab === "billing" && <Billing of={{ data: sum?.invoicing, error, reload }} mayEdit={mayEdit} />}
      </Tabs>
    </WorkPage>
  );
}

/** Work that has a page of its own, in one line each. */
function Waiting({ rows }: { rows: { count: number; noun: string; nouns?: string; text: string; href: string }[] }) {
  const open = rows.filter((r) => r.count > 0);
  if (!open.length) return null;
  return (
    <div className="note mb-4" data-tone="info">
      <div className="grid gap-1">{open.map((r) => <p key={r.href}><Link className="link" href={r.href}>{r.count} {r.count === 1 ? r.noun : r.nouns ?? `${r.noun}s`}</Link> {r.text}</p>)}</div>
    </div>
  );
}
