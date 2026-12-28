"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Paperclip } from "lucide-react";
import { useCanEdit } from "@/components/permissions";
import { Field, Files, Section } from "@/components/record";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Badge } from "@/components/ui/status-badge";
import { addDays, isoDate, jumlah, rupiah, tanggal } from "@/lib/format";
import { refreshRecords, request, useRecords } from "@/lib/records";
import { parseTaxInvoiceNumber } from "@/lib/tax-invoice";
import { toast } from "@/lib/toast";

interface Bill {
  id: string;
  billNumber: string;
  billKind: string;
  status: string;
  vendorInvoiceNumber: string | null;
  dueDate: string | null;
  totalAmount: number;
  grandTotal: number;
  paidAmount: number;
  matchStatus: string | null;
  matchNote: string | null;
  matchOverrideAt: string | null;
}

interface Data {
  ppnPercent: number;
  suggestedInvoiceAmount: number;
  bills: Bill[];
}

const MAX_MB = 4;
const MISMATCH = ["variance", "not_received"];

function stateOf(b: Bill) {
  if (b.status === "draft") return { label: "Awaiting vendor document", tone: "warning" as const };
  if (b.paidAmount + 0.5 >= b.grandTotal) return { label: "Paid", tone: "success" as const };
  return b.paidAmount > 0 ? { label: "Partially paid", tone: "warning" as const } : { label: "Awaiting payment", tone: "info" as const };
}

/** Vendor bills of one purchase order; recording one here lets finance pay it. */
export function VendorBills({ poId, open: ready }: { poId: string; open: boolean }) {
  const { data } = useRecords<Data>(`/api/purchase-orders/${poId}/bills`);
  const mayRecord = useCanEdit(["purchasing"]) && ready;
  const [open, setOpen] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const shown = !!data && (ready || data.bills.length > 0);

  // Opened through a link that asks for a bill: the section exists only now, so go to it now.
  useEffect(() => {
    if (shown && window.location.hash === "#tagihan") box.current?.scrollIntoView();
  }, [shown]);

  if (!shown) return null;
  return (
    <div className="sheet" id="tagihan" ref={box}>
      <Section
        title="Vendor bills"
        note="Record bills you have received with their documents, so finance can pay."
        tools={mayRecord && open !== "new" ? <Button type="button" variant="soft" size="sm" onClick={() => setOpen("new")}>Record received bill</Button> : undefined}
      >
        {open === "new" && <BillEntry poId={poId} ppnPercent={data.ppnPercent} amount={data.suggestedInvoiceAmount} onDone={() => setOpen(null)} />}
        {data.bills.length > 0 && (
          <ul>
            {data.bills.map((b) => {
              const state = stateOf(b);
              const mismatch = MISMATCH.includes(b.matchStatus ?? "") && !b.matchOverrideAt;
              return (
                <li key={b.id} className="task">
                  <div className="min-w-0">
                    <p className="task-title"><Link className="link" href={`/supply-chain/bills/${b.id}`}>{b.billNumber}</Link> <Badge tone={state.tone}>{state.label}</Badge></p>
                    <p className="task-meta">
                      {b.billKind === "down_payment" ? "Down payment (DP)" : b.vendorInvoiceNumber ? `Vendor invoice ${b.vendorInvoiceNumber}` : "Vendor invoice"}, {rupiah(b.grandTotal)} including PPN
                      {b.paidAmount > 0 && `, ${rupiah(b.paidAmount)} paid`}
                      {b.status !== "draft" && b.dueDate && `, due ${tanggal(b.dueDate)}`}
                    </p>
                    {mismatch && <p className="task-meta"><Badge tone="warning">Does not match the PO</Badge> {b.matchNote}</p>}
                  </div>
                  {b.status === "draft" && mayRecord && open !== b.id && <div className="task-side"><Button type="button" size="sm" variant="outline" onClick={() => setOpen(b.id)}>Document received</Button></div>}
                  {open === b.id && <div className="task-extra"><BillEntry poId={poId} ppnPercent={data.ppnPercent} amount={b.totalAmount} billId={b.id} onDone={() => setOpen(null)} /></div>}
                  <details className="task-extra">
                    <summary>Bill attachment</summary>
                    <Files type="Bill" id={b.id} canEdit={mayRecord} />
                  </details>
                </li>
              );
            })}
          </ul>
        )}
        {!data.bills.length && open !== "new" && <p className="sec-note">No bills for this PO yet.</p>}
      </Section>
    </div>
  );
}

interface EntryProps {
  poId: string;
  ppnPercent: number;
  /** Amount before PPN that the bill is expected to have. */
  amount: number;
  /** A bill already waiting for its document. */
  billId?: string;
  /** Lines of the purchase order the vendor has billed. */
  itemIds?: string[];
  onDone: () => void;
}

/** A vendor's bill with its document; saving hands it to finance. */
export function BillEntry({ poId, ppnPercent, amount, billId, itemIds, onDone }: EntryProps) {
  const [entry, setEntry] = useState({
    kind: "regular",
    vendorInvoiceNumber: "",
    vendorTaxInvoiceNumber: "",
    vendorTaxInvoiceDate: "",
    billDate: isoDate(),
    dueDate: addDays(isoDate(), 30),
    totalAmount: amount,
  });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const url = `/api/purchase-orders/${poId}/bills`;
  const post = <T,>(body: unknown) => request<T>(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const bind = (key: "kind" | "vendorInvoiceNumber" | "vendorTaxInvoiceNumber" | "vendorTaxInvoiceDate" | "billDate" | "dueDate") => ({
    value: entry[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setEntry({ ...entry, [key]: e.target.value }),
  });

  const wrong = () => {
    if (!entry.vendorInvoiceNumber.trim()) return "Enter the vendor's invoice number.";
    if (ppnPercent > 0) {
      const tax = parseTaxInvoiceNumber(entry.vendorTaxInvoiceNumber);
      if (!tax.ok) return tax.error.replace("Tax invoice number", "Vendor tax invoice number");
    }
    if (entry.totalAmount <= 0) return "Enter the bill amount before PPN.";
    if (!entry.billDate) return "Enter the bill date.";
    if (!file) return "Choose the vendor's bill document.";
    if (file.size > MAX_MB * 1024 * 1024) return `${file.name} is larger than ${MAX_MB} MB. Make it smaller, then choose it again.`;
  };

  const save = async () => {
    const trouble = wrong();
    setError(trouble ?? null);
    if (trouble) return;
    setBusy(true);
    const { kind, ...details } = entry;
    let made: string | undefined;
    try {
      if (!billId) made = (await post<{ id: string }>(itemIds ? { action: "create_from_items", itemIds } : { action: "create", kind, totalAmount: entry.totalAmount })).id;
      const target = billId ?? made;
      const form = new FormData();
      form.append("referenceType", "Bill");
      form.append("referenceId", target!);
      form.append("file", file!);
      await request("/api/attachments", { method: "POST", body: form });
      const { match } = await post<{ match: { status: string; note: string | null } | null }>({ action: "receive", billId: target, ...details, ppnPercent });
      await refreshRecords();
      toast.success(match && MISMATCH.includes(match.status) ? "Bill recorded, but it does not match the PO yet. The explanation is on the bill." : "Vendor bill recorded");
      onDone();
    } catch (reason) {
      // Without this, every failed try would leave an empty bill behind.
      if (made) await post({ action: "discard_draft", billId: made }).catch(() => {});
      setError((reason as Error).message);
      setBusy(false);
    }
  };

  return (
    <fieldset disabled={busy} className="entry">
      <div className="fields">
        {!billId && !itemIds && <Field label="Bill type"><Select {...bind("kind")}><option value="regular">Goods invoice</option><option value="down_payment">Down payment (DP)</option></Select></Field>}
        <Field label="Vendor invoice number" required><Input {...bind("vendorInvoiceNumber")} autoFocus autoComplete="off" /></Field>
        <Field label="Vendor tax invoice" required={ppnPercent > 0} hint="17 digits from Coretax, or 16 digits in the old format."><Input {...bind("vendorTaxInvoiceNumber")} inputMode="numeric" autoComplete="off" /></Field>
        <Field label="Tax invoice date"><Input {...bind("vendorTaxInvoiceDate")} type="date" /></Field>
        <Field label="Amount before PPN" required hint={`With PPN ${jumlah(ppnPercent)}%: ${rupiah(entry.totalAmount * (1 + ppnPercent / 100))}. Match it with the vendor's document.`}>
          <NumberInput money value={entry.totalAmount} onValue={(totalAmount) => setEntry({ ...entry, totalAmount })} />
        </Field>
        <Field label="Bill date" required><Input {...bind("billDate")} type="date" /></Field>
        <Field label="Due date"><Input {...bind("dueDate")} type="date" /></Field>
        <Field label="Bill document" required hint={`PDF or photo, up to ${MAX_MB} MB.`}>
          <div className="field-row">
            <input ref={input} type="file" accept=".pdf,image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}><Paperclip aria-hidden="true" />{file ? "Replace" : "Choose file"}</Button>
            {file && <span className="min-w-0 truncate">{file.name}</span>}
          </div>
        </Field>
      </div>
      {error && <p className="note" data-tone="danger" role="alert">{error}</p>}
      <div className="entry-actions">
        <Button type="button" onClick={() => void save()}>{busy ? "Saving…" : "Save bill"}</Button>
        <Button type="button" variant="outline" onClick={onDone}>Cancel</Button>
      </div>
    </fieldset>
  );
}
