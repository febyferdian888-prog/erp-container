"use client";

import { useState } from "react";
import { Field } from "@/components/record";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Popup } from "@/components/ui/popup";
import { isoDate } from "@/lib/format";
import { change } from "@/lib/records";

export interface Outlook {
  id: string;
  number: string;
  probability: number | null;
  salesPic: string | null;
  closeDate: string | null;
  followUpAt: string | null;
}

/** What sales expects of a quotation: the chance, the date, who follows it up, and when. */
export function Forecast({ of, people = [], onClose }: { of: Outlook; people?: string[]; onClose: () => void }) {
  const [draft, setDraft] = useState({ chance: of.probability ?? 50, pic: of.salesPic ?? "", close: isoDate(of.closeDate), next: isoDate(of.followUpAt) });
  const save = () => change(`/api/sales/pipeline/${of.id}`, "PATCH", { probability: draft.chance, salesPic: draft.pic, targetCloseDate: draft.close || null, nextFollowUpAt: draft.next || null }, `${of.number} forecast saved`);

  return (
    <Popup title={`${of.number} forecast`} text="Used to calculate the pipeline value and to remind you of follow-ups. Not printed on the quotation." confirm="Save forecast" onSave={save} onClose={onClose}>
      <Field label="Chance of winning (%)"><NumberInput value={draft.chance} max={100} onValue={(chance) => setDraft({ ...draft, chance: Math.round(chance) })} autoFocus /></Field>
      <Field label="Expected decision"><Input type="date" value={draft.close} onChange={(e) => setDraft({ ...draft, close: e.target.value })} /></Field>
      <Field label="Next follow-up"><Input type="date" value={draft.next} onChange={(e) => setDraft({ ...draft, next: e.target.value })} /></Field>
      <Field label="Sales PIC">
        <Input value={draft.pic} list="pic-sales" autoComplete="off" onChange={(e) => setDraft({ ...draft, pic: e.target.value })} />
      </Field>
      <datalist id="pic-sales">{people.map((name) => <option key={name} value={name} />)}</datalist>
    </Popup>
  );
}
