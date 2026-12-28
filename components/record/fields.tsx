"use client";

import { cloneElement, isValidElement, useId } from "react";
import { rupiah } from "@/lib/format";
import { cn } from "@/lib/utils";

interface ControlProps {
  id?: string;
  required?: boolean;
  "aria-describedby"?: string;
}

interface FieldProps {
  label: string;
  hint?: React.ReactNode;
  required?: boolean;
  wide?: boolean;
  children: React.ReactNode;
}

/** Label and control side by side; the label is tied to the control it is given. */
export function Field({ label, hint, required, wide, children }: FieldProps) {
  const own = useId();
  const control = isValidElement<ControlProps>(children) ? children : null;
  const id = control?.props.id ?? own;
  const note = hint ? `${own}-hint` : undefined;
  return (
    <div className={cn("field", wide && "field-wide")}>
      <label htmlFor={control ? id : undefined}>{label}{required && <span className="req" aria-hidden="true">{"\u00a0"}*</span>}</label>
      <div>
        {control ? cloneElement(control, { id, required: required || control.props.required, "aria-describedby": note }) : children}
        {hint && <p id={note} className="field-hint">{hint}</p>}
      </div>
    </div>
  );
}

/** A value the user reads but does not type. */
export function Value({ label, hint, wide, children }: Omit<FieldProps, "required">) {
  return (
    <div className={cn("field", wide && "field-wide")}>
      <span className="field-label">{label}</span>
      <div>
        <div className="field-value">{children}</div>
        {hint && <p className="field-hint">{hint}</p>}
      </div>
    </div>
  );
}

export function Section({ title, note, tools, fields, one, children }: { title?: string; note?: React.ReactNode; tools?: React.ReactNode; fields?: boolean; one?: boolean; children: React.ReactNode }) {
  return (
    <section className="sheet-sec">
      {(title || tools) && (
        <div className="sec-head">
          <div>
            {title && <h2 className="sec-title">{title}</h2>}
            {note && <p className="sec-note">{note}</p>}
          </div>
          {tools}
        </div>
      )}
      {fields ? <div className={cn("fields", one && "fields-1")}>{children}</div> : children}
    </section>
  );
}

export function Totals({ rows, grand }: { rows: [label: string, amount: number][]; grand: [label: string, amount: number] }) {
  return (
    <dl className="totals">
      {rows.map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{rupiah(amount)}</dd></div>)}
      <div className="grand"><dt>{grand[0]}</dt><dd>{rupiah(grand[1])}</dd></div>
    </dl>
  );
}
