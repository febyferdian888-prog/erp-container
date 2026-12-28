"use client";

import { useState } from "react";
import Link from "next/link";
import { useCanEdit } from "@/components/permissions";
import { Field } from "@/components/record";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { SheetSkeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs } from "@/components/ui/tabs";
import { counted, isoDate, jumlah, persen, rupiah, tanggal } from "@/lib/format";
import { EXPENSE, word } from "@/lib/labels";
import type { ProjectFinancials } from "@/lib/project-money";
import { send, useRecords } from "@/lib/records";
import { toast } from "@/lib/toast";

interface Overview {
  financials: ProjectFinancials;
  estimatedCostNote: string | null;
  estimatedCostUpdatedAt: string | null;
  estimatedCostUpdatedBy: string | null;
  salesOrder: { soNumber: string } | null;
  stages: { id: string; stageName: string }[];
  purchaseOrders: { id: string; poNumber: string; status: string; supplierName: string; subtotal: number; billed: number }[];
  reimbursements: { id: string; amount: string; status: string; category: string | null; employee: { name: string } }[];
  timesheets: { totalHours: number };
  changeOrders: { id: string; changeNumber: string; title: string; description: string | null; valueImpact: number; budgetImpact: number; status: string; requestedBy: string | null }[];
  qualityChecks: { id: string; checkNumber: string; title: string; result: string; inspectedBy: string | null; inspectedAt: string | null; notes: string | null; stageId: string | null }[];
  handoverDocuments: { id: string; documentNumber: string; handoverDate: string; scope: string | null; customerSignee: string | null; companySignee: string | null; status: string }[];
}

interface PartProps {
  url: string;
  data: Overview;
  mayEdit: boolean;
}

/** Sends a decision about one row and says what happened. */
const decide = (url: string, body: Record<string, unknown>, done: string) =>
  send(url, "PATCH", body).then(() => toast.success(done), (reason: Error) => toast.error(reason.message));

const signed = (amount: number) => `${amount > 0 ? "+" : ""}${rupiah(amount)}`;

/** Money, changes, inspections, and handovers of one project. */
export function ProjectBook({ projectId }: { projectId: string }) {
  const url = `/api/projects/${projectId}`;
  const { data, error, reload } = useRecords<Overview>(`${url}/overview`);
  const mayEdit = useCanEdit(["operational"]);
  const [tab, setTab] = useState("cost");

  if (!data) return error ? <ErrorState text={error} onRetry={reload} /> : <SheetSkeleton />;
  const part = { url, data, mayEdit };
  return (
    <section className="sheet">
      <Tabs
        label="Project details"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "cost", label: "Costs and margin" },
          { key: "change", label: "Change orders", count: data.changeOrders.length },
          { key: "check", label: "Inspections", count: data.qualityChecks.length },
          { key: "handover", label: "Handovers", count: data.handoverDocuments.length },
        ]}
      >
        <div className="sheet-sec">
          {tab === "cost" && <Cost {...part} />}
          {tab === "change" && <Changes {...part} />}
          {tab === "check" && <Checks {...part} />}
          {tab === "handover" && <Handovers {...part} />}
        </div>
      </Tabs>
    </section>
  );
}

/** A small form that adds one row, opened by a button above the list. */
function Entry<T extends object>({ note, add, url, method = "POST", blank, done, open: always, onClose, children }: {
  note: string;
  add: string;
  url: string;
  method?: "POST" | "PATCH";
  blank: T;
  done: string;
  open?: boolean;
  onClose?: () => void;
  children: (draft: T, set: (patch: Partial<T>) => void) => React.ReactNode;
}) {
  const [draft, setDraft] = useState<T | null>(always ? blank : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => { setDraft(null); setError(null); onClose?.(); };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await send(url, method, draft);
      toast.success(done);
      close();
    } catch (reason) {
      setError((reason as Error).message);
    }
    setBusy(false);
  };

  if (!draft) {
    return (
      <div className="sec-head">
        <p className="sec-note">{note}</p>
        <Button type="button" variant="soft" size="sm" onClick={() => setDraft(blank)}>{add}</Button>
      </div>
    );
  }
  return (
    <form className="entry" onSubmit={save}>
      <fieldset disabled={busy} className="contents">
        <div className="fields">{children(draft, (patch) => setDraft({ ...draft, ...patch }))}</div>
        {error && <p className="note" data-tone="danger" role="alert">{error}</p>}
        <div className="entry-actions">
          <Button type="submit">{busy ? "Saving…" : "Save"}</Button>
          <Button type="button" variant="outline" onClick={close}>Cancel</Button>
        </div>
      </fieldset>
    </form>
  );
}

function Row({ label, note, sum, children }: { label: string; note?: React.ReactNode; sum?: boolean; children: React.ReactNode }) {
  return <tr data-sum={sum ? "" : undefined}><td>{label}{note && <span className="block text-ink-2">{note}</span>}</td><td className="num">{children}</td></tr>;
}

function Cost({ url, data, mayEdit }: PartProps) {
  const [edit, setEdit] = useState(false);
  const f = data.financials;
  const over = f.budgetDeviation;
  const unknown = <span className="text-ink-2">Cannot be calculated yet</span>;

  return (
    <div className="split">
      <div>
        <h3 className="sec-title">Estimated margin</h3>
        <table className="plain">
          <tbody>
            <Row label="Contract value" note={data.salesOrder ? <>{data.salesOrder.soNumber}, before PPN{f.changeOrderValueTotal !== 0 && `, including approved changes of ${signed(f.changeOrderValueTotal)}`}</> : "Link the Sales Order at the top of this page."}>
              {f.contractValue === null ? unknown : rupiah(f.contractValue)}
            </Row>
            <Row label="Costs so far" note="Approved vendor bills and reimbursements">{rupiah(f.actualCost)}</Row>
            <Row label="POs not billed by vendors yet">{rupiah(f.committedCost)}</Row>
            <Row
              label="Costs still to come"
              note={(
                <>
                  {f.estimatedCostToComplete === null ? "Your estimate, such as labour and materials not ordered yet. Enter 0 if nothing is left." : <>{data.estimatedCostNote && `${data.estimatedCostNote}. `}Entered {tanggal(data.estimatedCostUpdatedAt)} by {data.estimatedCostUpdatedBy}.</>}
                  {mayEdit && !edit && <> <button type="button" className="btn btn-link" onClick={() => setEdit(true)}>{f.estimatedCostToComplete === null ? "Enter estimate" : "Edit"}</button></>}
                </>
              )}
            >
              {f.estimatedCostToComplete === null ? <span className="text-ink-2">Not filled in</span> : rupiah(f.estimatedCostToComplete)}
            </Row>
            <Row sum label="Estimated total cost">{f.estimatedFinalCost === null ? unknown : rupiah(f.estimatedFinalCost)}</Row>
            <Row sum label="Estimated margin">{f.estimatedMargin === null ? unknown : <span className={f.estimatedMargin < 0 ? "text-danger" : undefined}>{rupiah(f.estimatedMargin)} ({persen(f.estimatedMarginPercent)})</span>}</Row>
          </tbody>
        </table>
        {edit && (
          <Entry note="" add="" open url={`${url}/overview`} method="PATCH" blank={{ estimatedCostToComplete: f.estimatedCostToComplete ?? 0, note: data.estimatedCostNote ?? "" }} done="Cost estimate saved" onClose={() => setEdit(false)}>
            {(draft, set) => (
              <>
                <Field label="Remaining cost (Rp)" required><NumberInput money autoFocus value={draft.estimatedCostToComplete} onValue={(estimatedCostToComplete) => set({ estimatedCostToComplete })} /></Field>
                <Field label="Basis of the estimate"><Input value={draft.note} onChange={(e) => set({ note: e.target.value })} /></Field>
              </>
            )}
          </Entry>
        )}
      </div>
      <div>
        <h3 className="sec-title">Budget and cash</h3>
        <table className="plain">
          <tbody>
            <Row label="Budget" note={f.changeOrderBudgetTotal !== 0 && `Including approved changes of ${signed(f.changeOrderBudgetTotal)}`}>{rupiah(f.budget)}</Row>
            <Row label={over > 0 ? "Over budget" : "Remaining budget"} note={f.isFinal ? undefined : "Does not include costs still to come"}><span className={over > 0 ? "font-semibold text-danger" : undefined}>{rupiah(Math.abs(over))}</span></Row>
            <Row label="Invoiced" note="Including PPN">{rupiah(f.invoicedRevenue)}</Row>
            <Row label="Cash in from the customer">{rupiah(f.cashIn)}</Row>
            <Row label="Cash out to vendors">{rupiah(f.cashOut)}</Row>
            {data.timesheets.totalHours > 0 && <Row label="Hours logged">{counted(jumlah(data.timesheets.totalHours), "hour")}</Row>}
          </tbody>
        </table>
      </div>
      <div className="split-all">
        <h3 className="sec-title">Where the costs come from</h3>
        {!data.purchaseOrders.length && !data.reimbursements.length && <p className="sec-note">No POs or reimbursements for this project yet. POs created from this project&apos;s Sales Order or Purchase Request appear here on their own.</p>}
        {(data.purchaseOrders.length > 0 || data.reimbursements.length > 0) && (
          <div className="overflow-x-auto">
            <table className="plain">
              <thead><tr><th scope="col">Document</th><th scope="col">Status</th><th scope="col" className="num">Value</th><th scope="col" className="num">Billed</th></tr></thead>
              <tbody>
                {data.purchaseOrders.map((po) => (
                  <tr key={po.id}>
                    <td><Link className="link" href={`/supply-chain/purchase-orders/${po.id}`}>{po.poNumber}</Link><span className="block text-ink-2">{po.supplierName}</span></td>
                    <td><StatusBadge kind="PurchaseOrder" status={po.status} /></td>
                    <td className="num">{rupiah(po.subtotal)}</td>
                    <td className="num">{rupiah(po.billed)}</td>
                  </tr>
                ))}
                {data.reimbursements.map((r) => (
                  <tr key={r.id}>
                    <td>{word(EXPENSE, r.category) || "Reimbursement"}<span className="block text-ink-2">{r.employee.name}</span></td>
                    <td><StatusBadge kind="Reimbursement" status={r.status} /></td>
                    <td className="num">{rupiah(r.amount)}</td>
                    <td className="num">{r.status === "approved" || r.status === "paid" ? rupiah(r.amount) : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function Changes({ url, data, mayEdit }: PartProps) {
  const note = "Work added or removed after the contract. The contract value and budget change only after approval.";
  return (
    <>
      {mayEdit ? (
        <Entry note={note} add="Request change" url={`${url}/change-orders`} blank={{ title: "", description: "", valueImpact: 0, budgetImpact: 0 }} done="Change recorded and waiting for approval">
          {(draft, set) => (
            <>
              <Field label="Change" required wide><Input autoFocus value={draft.title} placeholder="Add 2 side doors" onChange={(e) => set({ title: e.target.value })} /></Field>
              <Field label="Contract value (Rp)" hint="Use a minus sign for a reduction."><NumberInput money min={-Infinity} value={draft.valueImpact} onValue={(valueImpact) => set({ valueImpact })} /></Field>
              <Field label="Budget (Rp)"><NumberInput money min={-Infinity} value={draft.budgetImpact} onValue={(budgetImpact) => set({ budgetImpact })} /></Field>
              <Field label="Description" wide><Textarea rows={2} value={draft.description} onChange={(e) => set({ description: e.target.value })} /></Field>
            </>
          )}
        </Entry>
      ) : <p className="sec-note">{note}</p>}
      <ul>
        {data.changeOrders.map((c) => (
          <li key={c.id} className="task">
            <div className="min-w-0">
              <p className="task-title"><strong>{c.title}</strong> <StatusBadge kind="Approval" status={c.status} /></p>
              <p className="task-meta">{c.changeNumber}, contract value {signed(c.valueImpact)}, budget {signed(c.budgetImpact)}{c.requestedBy && `, requested by ${c.requestedBy}`}</p>
              {c.description && <p className="task-meta">{c.description}</p>}
            </div>
            {mayEdit && c.status === "pending" && (
              <div className="task-side">
                <Button type="button" size="sm" onClick={() => void decide(`${url}/change-orders/${c.id}`, { status: "approved" }, "Change approved")}>Approve</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => void decide(`${url}/change-orders/${c.id}`, { status: "rejected" }, "Change rejected")}>Reject</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function Checks({ url, data, mayEdit }: PartProps) {
  const note = "Work inspection results, by stage where needed.";
  const record = (id: string, result: string) => void decide(`${url}/quality-checks/${id}`, { result }, "Inspection result saved");
  return (
    <>
      {mayEdit ? (
        <Entry note={note} add="Add inspection" url={`${url}/quality-checks`} blank={{ title: "", stageId: "", notes: "" }} done="Inspection added">
          {(draft, set) => (
            <>
              <Field label="What is inspected" required><Input autoFocus value={draft.title} placeholder="Frame inspection" onChange={(e) => set({ title: e.target.value })} /></Field>
              {data.stages.length > 0 && <Field label="Stage"><Select value={draft.stageId} onChange={(e) => set({ stageId: e.target.value })}><option value="">Not tied to a stage</option>{data.stages.map((s) => <option key={s.id} value={s.id}>{s.stageName}</option>)}</Select></Field>}
              <Field label="Note" wide><Textarea rows={2} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
            </>
          )}
        </Entry>
      ) : <p className="sec-note">{note}</p>}
      <ul>
        {data.qualityChecks.map((q) => (
          <li key={q.id} className="task">
            <div className="min-w-0">
              <p className="task-title"><strong>{q.title}</strong> <StatusBadge kind="QualityCheck" status={q.result} /></p>
              <p className="task-meta">{[q.checkNumber, data.stages.find((s) => s.id === q.stageId)?.stageName, q.inspectedAt && `inspected ${tanggal(q.inspectedAt)} by ${q.inspectedBy}`].filter(Boolean).join(", ")}</p>
              {q.notes && <p className="task-meta">{q.notes}</p>}
            </div>
            {mayEdit && (q.result === "pending" || q.result === "rework") && (
              <div className="task-side">
                <Button type="button" size="sm" onClick={() => record(q.id, "passed")}>Passed</Button>
                {q.result === "pending" && <Button type="button" size="sm" variant="outline" onClick={() => record(q.id, "rework")}>Needs rework</Button>}
                <Button type="button" size="sm" variant="outline" onClick={() => record(q.id, "failed")}>Failed</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function Handovers({ url, data, mayEdit }: PartProps) {
  const note = "Handover certificates (BAST) for part or all of the work.";
  return (
    <>
      {mayEdit ? (
        <Entry note={note} add="Create handover" url={`${url}/handovers`} blank={{ handoverDate: isoDate(), scope: "", customerSignee: "", companySignee: "" }} done="Handover created">
          {(draft, set) => (
            <>
              <Field label="Date" required><Input autoFocus type="date" value={draft.handoverDate} onChange={(e) => set({ handoverDate: e.target.value })} /></Field>
              <Field label="What is handed over"><Input value={draft.scope} placeholder="Stage 1 handover" onChange={(e) => set({ scope: e.target.value })} /></Field>
              <Field label="Received by"><Input value={draft.customerSignee} placeholder="Name on the customer's side" onChange={(e) => set({ customerSignee: e.target.value })} /></Field>
              <Field label="Handed over by"><Input value={draft.companySignee} placeholder="Name from MDA" onChange={(e) => set({ companySignee: e.target.value })} /></Field>
            </>
          )}
        </Entry>
      ) : <p className="sec-note">{note}</p>}
      <ul>
        {data.handoverDocuments.map((h) => (
          <li key={h.id} className="task">
            <div className="min-w-0">
              <p className="task-title"><strong>{h.documentNumber}</strong> <StatusBadge kind="Handover" status={h.status} /></p>
              <p className="task-meta">{[tanggal(h.handoverDate), h.scope, h.companySignee && `handed over by ${h.companySignee}`, h.customerSignee && `received by ${h.customerSignee}`].filter(Boolean).join(", ")}</p>
            </div>
            {mayEdit && h.status === "draft" && (
              <div className="task-side">
                <Button type="button" size="sm" onClick={() => void decide(`${url}/handovers/${h.id}`, { status: "signed" }, "Handover marked as signed")}>Already signed</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => void decide(`${url}/handovers/${h.id}`, { status: "cancelled" }, "Handover cancelled")}>Cancel</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
