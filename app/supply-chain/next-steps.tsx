"use client";

import Link from "next/link";
import { useCanEdit } from "@/components/permissions";
import { approvalsChanged } from "@/components/shell/pending-approvals";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/status-badge";
import { ActButton, Fact, GoodsList, joined, WorkList, type Source } from "@/components/work";
import { ask } from "@/lib/dialog";
import { rupiah, tanggal } from "@/lib/format";
import type { PoOwner, PoStage } from "@/lib/po-workflow";
import { change } from "@/lib/records";
import { progressTone } from "@/lib/status";

export interface OpenOrder {
  id: string;
  poNumber: string;
  deliveryDate: string | null;
  supplierName: string;
  total: number;
  items: { description: string; quantity: number; unit: string | null; received: number }[];
  salesOrders: { id: string; soNumber: string }[];
  owner: PoOwner;
  stage: PoStage;
}

const WAITS_FOR: Record<PoOwner, string> = { scm: "", director: "Waiting for the Owner", finance: "Waiting for finance", vendor: "Waiting for the vendor", none: "" };

const STEP = {
  send: { label: "Send to vendor", ask: "The PO becomes sent and its draft goods receipt is prepared. Make sure you have sent the PDF to the vendor.", done: "marked as sent to the vendor" },
  confirm: { label: "Vendor confirmed", ask: "Record this after the vendor confirms they can fulfil the order.", done: "confirmed by the vendor" },
  dp_bill: { label: "Prepare DP bill", ask: "The DP bill is created as a draft. Finance can pay it after the vendor's document is uploaded.", done: "already has a draft DP bill" },
} as const;

/** What has been billed and paid so far, in one sentence. */
function money({ stage }: OpenOrder) {
  const { dpBill: dp, dpPercent = 0, payment: pay } = stage;
  const down = dp
    ? `DP ${rupiah(dp.grandTotal)} ${dp.status === "draft" ? "waiting for the vendor's document" : dp.paidAmount + 0.5 >= dp.grandTotal ? "paid" : "unpaid"}`
    : dpPercent > 0 && `DP ${dpPercent}% not billed by the vendor yet`;
  return joined(down, !!pay && pay.billed > 0 && `${rupiah(pay.paid)} of ${rupiah(pay.poTotal)} paid`);
}

export function NextSteps({ of, mayEdit }: { of: Source<OpenOrder>; mayEdit: boolean }) {
  const mine = of.data?.filter((o) => o.owner === "scm");
  const others = of.data?.filter((o) => o.owner !== "scm");
  const common = {
    keyOf: (o: OpenOrder) => o.id,
    search: (o: OpenOrder) => [o.poNumber, o.supplierName, ...o.salesOrders.map((s) => s.soNumber), ...o.items.map((i) => i.description)],
    hint: "Search PO, vendor, or item",
    children: (o: OpenOrder) => <OrderRow order={o} mayEdit={mayEdit} />,
  };

  return (
    <>
      <WorkList
        title="Waiting for procurement"
        of={{ ...of, data: mine }}
        empty={{ title: "No POs are waiting for you", text: "POs appear here when the next step is up to procurement: requesting approval, sending, recording the confirmation, or recording a bill." }}
        {...common}
      />
      {!!others?.length && <WorkList title="Waiting for others" of={{ ...of, data: others }} empty={{ title: "", text: "" }} {...common} />}
    </>
  );
}

function OrderRow({ order: o, mayEdit }: { order: OpenOrder; mayEdit: boolean }) {
  const mayReceive = useCanEdit(["warehouse"]);
  const { stage } = o;
  const href = `/supply-chain/purchase-orders/${o.id}`;
  const paid = money(o);

  const advance = async (action: keyof typeof STEP) => {
    const step = STEP[action];
    if (await ask({ title: `${step.label}: ${o.poNumber}?`, text: step.ask, confirm: step.label })) {
      await change(`/api/purchase-orders/${o.id}/advance`, "POST", { action }, `${o.poNumber} ${step.done}`);
    }
  };
  const submit = async () => {
    if (await change("/api/approvals", "POST", { referenceType: "PurchaseOrder", referenceId: o.id }, `Approval requested for ${o.poNumber}`)) approvalsChanged();
  };

  return (
    <>
      <div className="min-w-0">
        <p className="task-title"><Link className="link" href={href}>{o.poNumber}</Link> {o.supplierName} <Badge tone={progressTone(stage.tone)}>{stage.label}</Badge></p>
        <p className="task-meta"><strong className="font-semibold text-ink">{WAITS_FOR[o.owner] || "Next step"}:</strong> {stage.next}</p>
        <p className="task-meta">
          <span>
            {o.salesOrders.length ? <>For {o.salesOrders.map((s, i) => <span key={s.id}>{i > 0 && ", "}<Link className="link" href={`/supply-chain/sales-orders/${s.id}`}>{s.soNumber}</Link></span>)}</> : "Not tied to a Sales Order"}
            {paid && `. ${paid}`}
          </span>
        </p>
        <GoodsList items={o.items.map((i) => ({ ...i, note: i.received > 0 ? `received by ${i.received}` : undefined }))} />
      </div>
      <Fact value={rupiah(o.total)} note={o.deliveryDate ? `Goods arrive ${tanggal(o.deliveryDate)}` : "No arrival date set"} />
      {mayEdit && (
        <div className="task-side">
          {stage.action === "request_approval" && <ActButton act={submit}>{stage.approval === "rejected" ? "Request again" : "Request approval"}</ActButton>}
          {stage.action && stage.action !== "request_approval" && <ActButton act={() => advance(stage.action as keyof typeof STEP)}>{STEP[stage.action].label}</ActButton>}
          {(stage.key === "needs_bill" || stage.key === "dp_awaiting_vendor_bill") && <Button asChild size="sm" variant="soft"><Link href={`${href}#tagihan`}>Record bill</Link></Button>}
          {stage.receiptId && <Button asChild size="sm" variant="outline"><Link href={`/supply-chain/goods-receipts/${stage.receiptId}`}>{mayReceive ? "Check receipt" : "View receipt"}</Link></Button>}
        </div>
      )}
    </>
  );
}
