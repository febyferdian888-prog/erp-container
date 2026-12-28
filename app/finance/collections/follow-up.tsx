"use client";

import { useState } from "react";
import Link from "next/link";
import { useCanEdit } from "@/components/permissions";
import { Field } from "@/components/record";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Drawer } from "@/components/ui/popup";
import { Skeleton } from "@/components/ui/skeleton";
import { ActButton } from "@/components/work";
import { counted, rupiah, tanggal, tanggalJam } from "@/lib/format";
import { change, useRecords } from "@/lib/records";

export interface Receivable {
  id: string;
  invoiceNumber: string;
  customerName: string;
  dueDate: string | null;
  balanceDue: number;
  daysOverdue: number;
}

interface Note {
  id: string;
  type: keyof typeof KIND;
  note: string;
  promiseDate: string | null;
  promiseAmount: number | null;
  nextFollowUpAt: string | null;
  createdBy: string | null;
  createdAt: string;
}

const KIND = { follow_up: "Follow-up", payment_promise: "Promise to pay", obstacle: "Obstacle" };
const EMPTY = { type: "follow_up" as keyof typeof KIND, note: "", promiseDate: "", promiseAmount: 0, nextFollowUpAt: "" };

/** Who collects this invoice, what the customer has said so far, and a form for the next note. */
export function FollowUp({ of, people, onClose }: { of: Receivable; people: string[]; onClose: () => void }) {
  const url = `/api/finance/collections/${of.id}`;
  const { data, error, reload } = useRecords<{ collectionsPic: string | null; followUps: Note[] }>(url);
  const mayEdit = useCanEdit(["finance"]);
  const [draft, setDraft] = useState(EMPTY);
  const [pic, setPic] = useState<string | null>(null);
  const who = pic ?? data?.collectionsPic ?? "";
  const set = (patch: Partial<typeof EMPTY>) => setDraft({ ...draft, ...patch });

  const save = async () => {
    const { type, note, promiseDate, promiseAmount, nextFollowUpAt } = draft;
    const promise = type === "payment_promise" && { promiseDate: promiseDate || undefined, promiseAmount: promiseAmount || undefined };
    if (await change(url, "POST", { type, note, ...promise, nextFollowUpAt: nextFollowUpAt || undefined }, "Collection note saved")) setDraft(EMPTY);
  };

  return (
    <Drawer title={of.invoiceNumber} onClose={onClose}>
      <section className="detail-sec">
        <p className="text-[14px]">{of.customerName}</p>
        <p className="mt-2 text-[20px] font-bold tracking-tight">{rupiah(of.balanceDue)}</p>
        <p className={of.daysOverdue > 0 ? "text-[13px] font-semibold text-danger" : "text-[13px] text-ink-2"}>
          {of.dueDate ? `Due ${tanggal(of.dueDate)}${of.daysOverdue > 0 ? `, ${counted(of.daysOverdue, "day")} late` : ""}` : "No due date"}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {mayEdit && <Button asChild variant="soft"><Link href={`/finance/kwitansi/new?invoiceId=${of.id}`}>Record payment</Link></Button>}
          <Button asChild variant="outline"><Link href={`/finance/invoices/${of.id}`}>Open invoice</Link></Button>
        </div>
      </section>

      {error && !data && <section className="detail-sec"><p className="sec-note">{error} <button type="button" className="link" onClick={reload}>Try again</button></p></section>}
      {!data && !error && <section className="detail-sec grid gap-3"><Skeleton className="h-9 w-full" /><Skeleton className="h-24 w-full" /></section>}

      {data && mayEdit && (
        <section className="detail-sec">
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void change(url, "PATCH", { collectionsPic: who }, who.trim() ? `Collections assigned to ${who.trim()}` : "Collections PIC cleared").then(() => setPic(null)); }}>
            <label className="grid flex-1 gap-1 text-[13px] font-medium text-ink-2">
              Collections PIC
              <Input value={who} list="pic-tagih" autoComplete="off" onChange={(e) => setPic(e.target.value)} />
            </label>
            <datalist id="pic-tagih">{people.map((name) => <option key={name} value={name} />)}</datalist>
            <Button type="submit" variant="outline" disabled={pic === null || pic.trim() === (data.collectionsPic ?? "")}>Save PIC</Button>
          </form>
        </section>
      )}
      {data && !mayEdit && data.collectionsPic && <section className="detail-sec"><p className="text-[13.5px]">Collections PIC: {data.collectionsPic}</p></section>}

      {data && mayEdit && (
        <section className="detail-sec">
          <h3 className="sec-title">Log follow-up</h3>
          <p className="sec-note mb-3">Visible to your team only. The customer receives no message.</p>
          <div className="options" role="radiogroup" aria-label="Note type">
            {(Object.keys(KIND) as (keyof typeof KIND)[]).map((key) => (
              <label key={key} className="option"><input type="radio" name="jenis-catatan" checked={draft.type === key} onChange={() => set({ type: key })} />{KIND[key]}</label>
            ))}
          </div>
          <div className="fields fields-1 mt-3">
            <Field label="Note" wide><Textarea rows={3} value={draft.note} onChange={(e) => set({ note: e.target.value })} placeholder="Called the finance department, documents are being checked" /></Field>
            {draft.type === "payment_promise" && (
              <>
                <Field label="Promised for"><Input type="date" value={draft.promiseDate} onChange={(e) => set({ promiseDate: e.target.value })} /></Field>
                <Field label="Amount (Rp)"><NumberInput money value={draft.promiseAmount} blank placeholder="Full balance due" onValue={(promiseAmount) => set({ promiseAmount })} /></Field>
              </>
            )}
            <Field label="Next follow-up"><Input type="date" value={draft.nextFollowUpAt} onChange={(e) => set({ nextFollowUpAt: e.target.value })} /></Field>
          </div>
          <ActButton size="default" variant="default" className="mt-3" disabled={!draft.note.trim()} act={save}>Save note</ActButton>
        </section>
      )}

      {data && (
        <section className="detail-sec">
          <h3 className="sec-title mb-3">Collection history</h3>
          {!data.followUps.length && <p className="sec-note">No notes yet. Write down calls and promises to pay so your colleagues know where things stand.</p>}
          <ol className="log">
            {data.followUps.map((f) => (
              <li key={f.id} className="log-item">
                <span className="avatar avatar-round" aria-hidden="true">{(f.createdBy ?? "?").slice(0, 1).toUpperCase()}</span>
                <div className="min-w-0">
                  <p><span className="log-who">{KIND[f.type]}</span></p>
                  <p className="whitespace-pre-line break-words">{f.note}</p>
                  {f.type === "payment_promise" && (f.promiseDate || f.promiseAmount) && <p className="font-semibold">Promise {[f.promiseAmount && rupiah(f.promiseAmount), f.promiseDate && `for ${tanggal(f.promiseDate)}`].filter(Boolean).join(" ")}</p>}
                  {f.nextFollowUpAt && <p className="text-ink-2">Next follow-up {tanggal(f.nextFollowUpAt)}</p>}
                  <p className="log-when">{[tanggalJam(f.createdAt), f.createdBy].filter(Boolean).join(", ")}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
    </Drawer>
  );
}
