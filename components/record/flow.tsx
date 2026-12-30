"use client";

import { useState } from "react";
import { LockKeyhole, LockKeyholeOpen } from "lucide-react";
import { useCanEdit, usePermissions } from "@/components/permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { askText } from "@/lib/dialog";
import { EXCEPTION_ROLES, RULES, type FlowState, type Lock } from "@/lib/flow";
import { isoDate, tanggal } from "@/lib/format";
import type { Area } from "@/lib/rbac-shared";
import { change, send, useRecords } from "@/lib/records";
import { toast } from "@/lib/toast";
import { Field, Section } from "./fields";

/** Locks and exceptions of one document. Older documents answer that nothing applies. */
export function useFlow(type: string, id: string | undefined) {
  return useRecords<FlowState>(id ? `/api/flow?type=${type}&id=${id}` : null).data;
}

async function allow(lock: Lock) {
  const reason = await askText({
    title: `${RULES[lock.rule].allows}?`,
    text: `${lock.message} Your name and reason are saved with the document.`,
    confirm: "Allow exception",
    input: { label: "Reason", placeholder: "Customer pays a DP before the goods are shipped" },
  });
  if (reason !== null) await change("/api/flow", "POST", { rule: lock.rule, id: lock.id, reason }, "Exception saved, the next step is open");
}

/**
 * Why the next step is closed, and who opened it by hand. Owners and Admins get the button
 * that lets this one document pass; `only` picks the rules that matter on the page.
 */
export function FlowNotes({ state, ahead = false, only }: { state: FlowState | undefined; ahead?: boolean; only?: Lock["rule"][] }) {
  const { me } = usePermissions();
  const mayAllow = !!me?.roles.some((r) => EXCEPTION_ROLES.includes(r));
  if (!state?.applies) return null;
  const shown = [...state.locks, ...(ahead ? state.later : [])].filter((l) => !only || only.includes(l.rule));
  return (
    <>
      {shown.map((l) => (
        <div key={l.rule} className="note" data-tone="warning">
          <LockKeyhole aria-hidden="true" />
          <p>{l.message}{!mayAllow && " An Owner or Admin can allow an exception."}</p>
          {mayAllow && <Button type="button" size="sm" variant="outline" className="ml-auto shrink-0" onClick={() => void allow(l)}>Allow exception</Button>}
        </div>
      ))}
      {state.exceptions.filter((e) => !only || only.includes(e.rule)).map((e) => (
        <div key={e.rule} className="note" data-tone="info">
          <LockKeyholeOpen aria-hidden="true" />
          <p><strong>Exception:</strong> {RULES[e.rule].allows}. {e.reason} ({e.createdBy}, {tanggal(e.createdAt)})</p>
        </div>
      ))}
    </>
  );
}

interface SignOffProps {
  title: string;
  note: string;
  /** Who may record it. */
  area: Area[];
  nameLabel: string;
  dateLabel: string;
  confirm: string;
  /** What is on record already. */
  signed: { name: string | null; date: string | null } | null;
  signedText: string;
  onSign: (name: string, date: string) => Promise<unknown>;
  done: string;
  onUndo?: () => Promise<unknown>;
}

/** The customer's own confirmation: who gave it and when. Kept apart from the form it belongs to. */
export function SignOff({ title, note, area, nameLabel, dateLabel, confirm, signed, signedText, onSign, done, onUndo }: SignOffProps) {
  const may = useCanEdit(area);
  const [name, setName] = useState(signed?.name ?? "");
  const [date, setDate] = useState(isoDate());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (job: () => Promise<unknown>, said: string) => {
    setBusy(true);
    setError("");
    try {
      await job();
      toast.success(said);
    } catch (reason) {
      setError((reason as Error).message);
    }
    setBusy(false);
  };

  return (
    <div className="sheet">
      <Section title={title} note={signed ? undefined : note} tools={signed && may && onUndo ? <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void run(onUndo, "Confirmation removed")}>Undo</Button> : undefined}>
        {signed ? (
          <p>{signedText} <strong>{signed.name || "the customer"}</strong>{signed.date ? ` on ${tanggal(signed.date)}` : ""}.</p>
        ) : may ? (
          <form onSubmit={(e) => { e.preventDefault(); void run(() => onSign(name, date), done); }}>
            <div className="fields">
              <Field label={nameLabel} required><Input name="signer" value={name} onChange={(e) => setName(e.target.value)} required /></Field>
              <Field label={dateLabel} required><Input name="signedOn" type="date" value={date} max={isoDate()} onChange={(e) => setDate(e.target.value)} required /></Field>
            </div>
            <Button type="submit" size="sm" variant="soft" className="mt-3" disabled={busy}>{busy ? "Saving…" : confirm}</Button>
          </form>
        ) : (
          <p className="task-meta">Not confirmed yet.</p>
        )}
        {error && <p className="note mt-2" data-tone="danger" role="alert">{error}</p>}
      </Section>
    </div>
  );
}

export const signDelivery = (id: string) => (receivedByName: string, receivedAt: string) => send(`/api/deliveries/${id}/move`, "POST", { to: "accepted", receivedByName, receivedAt });
