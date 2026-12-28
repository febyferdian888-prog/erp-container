"use client";

import { useState } from "react";
import { Stamp } from "lucide-react";
import { decide } from "@/components/record/decide";
import { approvalsChanged } from "@/components/shell/pending-approvals";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { rupiah } from "@/lib/format";
import { change, useRecords } from "@/lib/records";

interface State {
  state: "not_required" | "none" | "pending" | "approved" | "rejected";
  approval: { id: string; notes: string | null } | null;
  tiers: { role: string; status: "none" | "pending" | "approved" | "rejected" }[];
  threshold: number;
  amount: number;
  canDecide: boolean;
}

const TONE = { none: "warning", pending: "warning", approved: "success", rejected: "danger" } as const;

/** Approval state of a document above the value limit, with the buttons to ask for or give it. Once the document has `passed` that stage, a granted approval is old news. */
export function Approval({ type, id, passed }: { type: "PurchaseOrder" | "Quotation"; id: string; passed?: boolean }) {
  const { data } = useRecords<State>(`/api/approvals?referenceType=${type}&referenceId=${id}`);
  const [busy, setBusy] = useState(false);
  if (!data || data.state === "not_required" || (passed && data.state === "approved")) return null;

  const act = async (work: () => Promise<unknown>) => { setBusy(true); await work(); setBusy(false); };
  const submit = () => act(async () => {
    if (await change("/api/approvals", "POST", { referenceType: type, referenceId: id }, "Approval requested")) approvalsChanged();
  });
  const settle = (decision: "approved" | "rejected") => act(async () => { if (data.approval) await decide({ id: data.approval.id, amount: data.amount }, decision); });

  const waiting = data.tiers.find((t) => t.status === "pending")?.role ?? "Owner";
  const chain = data.tiers.length > 1 ? ` in order from ${data.tiers.map((t) => t.role).join(", then ")}` : ` from ${data.tiers[0]?.role ?? "Owner"}`;
  const text = {
    none: `Its value of ${rupiah(data.amount)} is above the ${rupiah(data.threshold)} limit. It needs approval${chain} before it can leave Draft.`,
    pending: `Waiting for approval by ${waiting} or an Admin.`,
    approved: "Approved. The document may be sent.",
    rejected: `Rejected${data.approval?.notes ? `: ${data.approval.notes}` : ""}. Edit the document, then request approval again.`,
  }[data.state];

  return (
    <div className="note approval" data-tone={TONE[data.state]}>
      <Stamp aria-hidden="true" />
      <div className="approval-text">
        <p>{text}</p>
        {data.tiers.length > 1 && data.state !== "none" && (
          <p className="approval-tiers">{data.tiers.map((t) => <span key={t.role}>{t.role} {t.status === "none" ? <span className="badge" data-tone="neutral">Not requested yet</span> : <StatusBadge kind="Approval" status={t.status} />}</span>)}</p>
        )}
      </div>
      {(data.state === "none" || data.state === "rejected") && (
        <Button type="button" variant="outline" disabled={busy} onClick={submit}>
          {data.state === "rejected" ? "Request again" : "Request approval"}
        </Button>
      )}
      {data.state === "pending" && data.canDecide && data.approval && (
        <div className="flex gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={() => settle("rejected")}>Reject</Button>
          <Button type="button" disabled={busy} onClick={() => settle("approved")}>Approve</Button>
        </div>
      )}
    </div>
  );
}
