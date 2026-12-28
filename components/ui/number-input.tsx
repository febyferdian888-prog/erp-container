"use client";

import { useState } from "react";
import { Input, type InputProps } from "@/components/ui/input";
import { jumlah } from "@/lib/format";

/** Reads "1.250.000", "1250000", "12,5" and "12.5" the way they are written in Indonesia. */
export function readNumber(text: string) {
  const plain = text.replace(/[^\d.,-]/g, "");
  if (!plain) return 0;
  const grouped = plain.includes(",") || /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(plain) || (plain.match(/\./g) ?? []).length > 1;
  const n = Number(grouped ? plain.replace(/\./g, "").replace(",", ".") : plain);
  return Number.isFinite(n) ? n : 0;
}

const typed = (n: number) => (n ? String(n).replace(".", ",") : "");

type Props = Omit<InputProps, "value" | "onChange" | "type" | "min" | "max"> & {
  value: number;
  onValue: (value: number) => void;
  min?: number;
  max?: number;
  /** Leaves the box empty for 0, so the placeholder can say what belongs there. */
  blank?: boolean;
};

/** Number box that groups thousands when it is not being typed in. */
export function NumberInput({ value, onValue, min = 0, max, blank, onFocus, onBlur, ...props }: Props) {
  const [text, setText] = useState<string | null>(null);

  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min, n));

  return (
    <Input
      {...props}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={text ?? (blank && !value ? "" : jumlah(value))}
      onChange={(e) => {
        setText(e.target.value);
        onValue(clamp(readNumber(e.target.value)));
      }}
      onFocus={(e) => {
        const box = e.target;
        if (!box.readOnly) {
          const plain = typed(value);
          // Written and selected right away, so even a very fast first key replaces the old number.
          if (box.value !== plain) box.value = plain;
          box.select();
          setText(plain);
          // A mouse click moves the caret after this event.
          requestAnimationFrame(() => { if (document.activeElement === box && box.value === plain) box.select(); });
        }
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setText(null);
        onBlur?.(e);
      }}
    />
  );
}
