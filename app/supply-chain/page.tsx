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

const TABS = ["order", "action", "goods", "billing"] as const;

export default function PurchasingDesk() {
  const needs = useRecords<Need[]>("/api/sales-orders/outstanding-items");
  const bought = useRecords<Bought[]>("/api/sales-orders/procurement-queue");
  const open = useRecords<OpenOrder[]>("/api/purchase-orders/queue");
  const summary = useRecords<Summary>("/api/purchase-orders/scm-summary");
  const mayEdit = useCanEdit(["purchasing"]);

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
          <Button asChild variant="outline"><Link href="/supply-chain/purchase-requests/new">New Purchase Request</Link></Button>
          <Button asChild><Link href="/supply-chain/purchase-orders/new">New Purchase Order</Link></Button>
        </>
      )}
    >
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
        {tab === "goods" && <Arrivals of={{ data: sum?.goods, error, reload }} mayEdit={mayEdit} />}
        {tab === "billing" && <Billing of={{ data: sum?.invoicing, error, reload }} mayEdit={mayEdit} />}
      </Tabs>
    </WorkPage>
  );
}
