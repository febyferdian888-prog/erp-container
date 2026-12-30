"use client";

import { useEffect, useRef } from "react";
import { FLOW, STAGE_OF, statusInfo, type StatusKind } from "@/lib/status";
import { centreIn } from "@/lib/utils";

interface Stage {
  key: string;
  label: string;
  state?: "done" | "now" | "stop";
  /** False when the document cannot jump to this stage by hand. */
  open?: boolean;
}

/** Row of arrows; a stage becomes a button when the document may be moved there. */
export function Arrows({ stages, onMove, label = "Document stages" }: { stages: Stage[]; onMove?: (key: string) => void; label?: string }) {
  const row = useRef<HTMLOListElement>(null);
  const here = stages.findIndex((s) => s.state === "now" || s.state === "stop");

  useEffect(() => centreIn(row.current, row.current?.children[here]), [here]);

  return (
    <ol ref={row} className="steps" aria-label={label}>
      {stages.map((s) => (
        <li key={s.key} aria-current={s.state === "now" || s.state === "stop" ? "step" : undefined}>
          {onMove && s.open !== false && s.state !== "now" && s.state !== "stop"
            ? <button type="button" className="step" data-state={s.state} title={`Move to stage ${s.label}`} onClick={() => onMove(s.key)}>{s.label}</button>
            : <span className="step" data-state={s.state}>{s.label}</span>}
        </li>
      ))}
    </ol>
  );
}

/** The path of a document as arrows; a stopped document shows where it ended. */
export function Steps({ kind, status, onMove, moves }: { kind: StatusKind; status: string; onMove?: (status: string) => void; moves?: string[] }) {
  const flow = FLOW[kind] ?? [];
  const at = flow.indexOf(STAGE_OF[kind]?.[status] ?? status);
  const now = statusInfo(kind, status);
  const here = now.tone === "danger" ? "stop" : "now";
  const stages: Stage[] = flow.map((key, i) => ({
    key,
    label: i === at ? now.label : statusInfo(kind, key).label,
    state: at < 0 ? undefined : i < at ? "done" : i === at ? here : undefined,
    open: !moves || moves.includes(key),
  }));
  if (at < 0) stages.push({ key: status, label: now.label, state: here });
  return <Arrows stages={stages} onMove={onMove} />;
}

const PURCHASE = ["Draft", "Approved", "Sent to vendor", "Confirmed by vendor", "Goods received", "Paid"];
const PURCHASE_AT: Record<string, number> = { sent: 2, confirmed: 3, partial_received: 4, received: 4, invoiced: 4 };

/** Where a purchase order really is: its approval, the vendor's goods, and what was paid. */
export function PurchaseSteps({ status, stage }: { status: string; stage: { key: string; label: string } }) {
  const at = stage.key === "paid" ? 5 : stage.key === "approved" ? 1 : PURCHASE_AT[status] ?? 0;
  const stopped = status === "cancelled";
  const stages: Stage[] = PURCHASE.map((label, i) => ({ key: label, label: !stopped && i === at ? stage.label : label, state: stopped ? undefined : i < at ? "done" : i === at ? "now" : undefined }));
  if (stopped) stages.push({ key: stage.key, label: stage.label, state: "stop" });
  return <Arrows stages={stages} />;
}

const ORDER = ["Procurement", "Vendor goods", "Ready to ship", "Delivery", "Invoice", "Completed"];
const ORDER_AT: Record<string, number> = {
  draft: 0, needs_purchasing: 0, partial_purchasing: 0, waiting_vendor: 1, partial_received: 1, waiting_payment: 2, ready_to_ship: 2,
  partial_delivery: 3, waiting_signature: 3, delivery_debt: 3, waiting_delivery: 3, waiting_invoice: 4, done: 5,
};
const SERVICE = ["Order", "Work and BASTP", "Invoice", "Completed"];
const SERVICE_AT: Record<string, number> = { draft: 0, waiting_payment: 1, waiting_handover: 1, waiting_signature: 1, waiting_invoice: 2, done: 3 };

/** Where a sales order really is, worked out from its POs, deliveries or BASTP, and invoices. */
export function OrderSteps({ progress }: { progress: { key: string; label: string; service?: boolean } }) {
  const at = (progress.service ? SERVICE_AT : ORDER_AT)[progress.key] ?? -1;
  const stages: Stage[] = (progress.service ? SERVICE : ORDER).map((label, i) => ({ key: label, label: i === at ? progress.label : label, state: at < 0 ? undefined : i < at ? "done" : i === at ? "now" : undefined }));
  if (at < 0) stages.push({ key: progress.key, label: progress.label, state: "stop" });
  return <Arrows stages={stages} />;
}
