"use client";

import { useState } from "react";
import { Field, Section } from "@/components/record";
import { Files } from "@/components/record/chatter";
import { useCanEdit } from "@/components/permissions";
import { Badge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { isoDate, rupiah, tanggal } from "@/lib/format";
import { METHOD, word } from "@/lib/labels";
import { decideReport, REPORT_STATE, type PaymentReport } from "@/lib/payment-report";
import { send, useRecords } from "@/lib/records";
import { toast } from "@/lib/toast";

/** Payments reported for this invoice that finance still has to find in the bank. */
export function PaymentReports({ invoiceId, left }: { invoiceId: string; left: number }) {
  const { data = [] } = useRecords<PaymentReport[]>(`/api/payment-reports?invoiceId=${invoiceId}`);
  const mayReport = useCanEdit(["sales", "finance"]);
  const mayDecide = useCanEdit(["finance"]);
  const [open, setOpen] = useState(false);
  const waiting = data.filter((r) => r.status === "pending").reduce((s, r) => s + r.amount, 0);
  const rest = Math.max(Math.round(left - waiting), 0);

  if (!data.length && (!mayReport || left <= 0.5)) return null;

  return (
    <div className="sheet" id="laporan-pembayaran">
      <Section
        title="Payment reports"
        note="For sales staff who hear that a customer has transferred. The payment is recorded only after finance confirms the money has arrived."
        tools={mayReport && !open && rest > 0 ? <Button type="button" variant="soft" size="sm" onClick={() => setOpen(true)}>Report payment</Button> : undefined}
      >
        {open && <ReportForm invoiceId={invoiceId} rest={rest} onDone={() => setOpen(false)} />}
        {data.length > 0 && (
          <ul>
            {data.map((r) => (
              <li key={r.id} className="task">
                <div className="min-w-0">
                  <p className="task-title"><strong>{rupiah(r.amount)}</strong> <Badge tone={REPORT_STATE[r.status].tone}>{REPORT_STATE[r.status].label}</Badge></p>
                  <p className="task-meta">{word(METHOD, r.method)}, {tanggal(r.paidDate)}{r.reportedByName ? `, reported by ${r.reportedByName}` : ""}</p>
                  {r.notes && <p className="task-meta">{r.notes}</p>}
                  {r.reviewNotes && <p className="task-meta">Finance note{r.reviewedByName ? ` (${r.reviewedByName})` : ""}: {r.reviewNotes}</p>}
                </div>
                {r.status === "pending" && mayDecide && (
                  <div className="task-side">
                    <Button type="button" size="sm" onClick={() => void decideReport(r, "approved")}>Money received</Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => void decideReport(r, "rejected")}>Reject</Button>
                  </div>
                )}
                <details className="task-extra">
                  <summary>Proof of transfer</summary>
                  <Files type="PaymentReport" id={r.id} canEdit={mayReport && r.status === "pending"} />
                </details>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

function ReportForm({ invoiceId, rest, onDone }: { invoiceId: string; rest: number; onDone: () => void }) {
  const [amount, setAmount] = useState(rest);
  const [paidDate, setPaidDate] = useState(isoDate());
  const [method, setMethod] = useState("transfer");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await send("/api/payment-reports", "POST", { invoiceId, amount, paidDate, method, notes });
      toast.success("Report sent. Attach the proof of transfer below.");
      onDone();
    } catch (reason) {
      setError((reason as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mb-4">
      <div className="fields">
        <Field label="Amount paid" required><NumberInput money value={amount} onValue={setAmount} autoFocus /></Field>
        <Field label="Payment date" required><Input type="date" value={paidDate} onChange={(e) => setPaidDate(e.target.value)} /></Field>
        <Field label="Payment method"><Select value={method} onChange={(e) => setMethod(e.target.value)}>{Object.entries(METHOD).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
        <Field label="Note"><Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Sending bank, account name" /></Field>
      </div>
      {error && <p className="note mt-2" data-tone="danger" role="alert">{error}</p>}
      <div className="mt-3 flex gap-2">
        <Button type="submit" size="sm" disabled={busy || amount <= 0}>{busy ? "Sending…" : "Send to finance"}</Button>
        <Button type="button" size="sm" variant="outline" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}
