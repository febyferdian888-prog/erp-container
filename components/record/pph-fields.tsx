"use client";

import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { rupiah } from "@/lib/format";
import { Field } from "./fields";

interface Props {
  /** Amount withheld, in rupiah. */
  amount: number;
  onAmount: (amount: number) => void;
  /** Value before PPN that the 2% is taken from. */
  base: number;
  label: string;
  hint: string;
  proof: React.ComponentProps<typeof Input>;
  proofDate: React.ComponentProps<typeof Input>;
}

/** PPh 23 withheld on an invoice or a vendor bill; the proof fields appear once there is an amount. */
export function PphFields({ amount, onAmount, base, label, hint, proof, proofDate }: Props) {
  const usual = Math.round(base * 2) / 100;
  return (
    <>
      <Field
        label={label}
        hint={<>{hint}{usual > 0 && usual !== amount && <> <button type="button" className="btn btn-link" onClick={() => onAmount(usual)}>Fill in 2% ({rupiah(usual)})</button></>}</>}
      >
        <NumberInput money value={amount} onValue={onAmount} />
      </Field>
      {amount > 0 && (
        <>
          <Field label="Withholding slip number" hint="Leave empty if not received yet."><Input {...proof} /></Field>
          <Field label="Withholding slip date"><Input {...proofDate} type="date" /></Field>
        </>
      )}
    </>
  );
}
