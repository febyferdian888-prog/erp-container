"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/state";
import { Badge } from "@/components/ui/status-badge";
import { Tabs } from "@/components/ui/tabs";
import { counted, jumlah, nominal, rupiah, tanggal } from "@/lib/format";
import { normName } from "@/lib/name-utils";
import type { ImportPreview, PreviewBill, PreviewItem, VendorMatch } from "@/lib/purchase-import";
import type { Tone } from "@/lib/status";
import { cn } from "@/lib/utils";

export interface Supplier {
  id: string;
  code: string;
  name: string;
}

interface VendorsProps {
  of: VendorMatch[];
  suppliers: Supplier[];
  /** Vendor id per normalised name; empty means a new vendor is made. */
  chosen: Record<string, string>;
  onChoose: (name: string, id: string) => void;
}

/** Names in the file next to the vendor they belong to; unknown ones first, since only those need a decision. */
export function Vendors({ of, suppliers, chosen, onChoose }: VendorsProps) {
  const unknown = of.filter((v) => !v.supplierId);
  const known = of.filter((v) => v.supplierId);
  const table = (rows: VendorMatch[]) => (
    <div className="lines-wrap flush">
      <table className="lines lines-read">
        <thead><tr><th scope="col">Name in the file</th><th scope="col" className="num">Row</th><th scope="col">Import as vendor</th></tr></thead>
        <tbody>
          {rows.map((v) => {
            const key = normName(v.name);
            return (
              <tr key={key}>
                <td><div className="cell strong">{v.name || <span className="text-danger">empty</span>}</div></td>
                <td data-label="Row" className="num"><div className="cell">{jumlah(v.rows)}</div></td>
                <td data-label="Import as vendor">
                  <div className="cell vendor-pick">
                    <Select aria-label={`Vendor for ${v.name}`} value={chosen[key] ?? ""} onChange={(e) => onChoose(key, e.target.value)}>
                      <option value="">Create new vendor</option>
                      {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}
                    </Select>
                    {!chosen[key] && v.suggestions.length > 0 && (
                      <span className="under">Similar to {v.suggestions.map((s) => <button key={s.id} type="button" className="link mr-2" onClick={() => onChoose(key, s.id)}>{s.name}</button>)}</span>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
  return (
    <section className="panel mb-3.5" aria-label="Vendor">
      <div className="panel-head">
        <div>
          <h2 className="panel-title">Vendor ({of.length})</h2>
          <p className="panel-note">{unknown.length ? `${counted(unknown.length, "name")} not registered. Choose an existing vendor if only the spelling differs, or leave it to create a new one.` : "All vendor names are registered."}</p>
        </div>
      </div>
      {unknown.length > 0 && table(unknown)}
      {known.length > 0 && (
        <details>
          <summary className="held-more">{counted(jumlah(known.length), "vendor")} matched</summary>
          {table(known)}
        </details>
      )}
    </section>
  );
}

type Group = "ready" | "check" | "fix" | "seen";

const LOOK: Record<Group, { label: string; tone: Tone }> = {
  ready: { label: "Ready", tone: "success" },
  check: { label: "Check first", tone: "warning" },
  fix: { label: "Needs fixing", tone: "danger" },
  seen: { label: "Already imported", tone: "neutral" },
};

const groupOf = (b: PreviewBill): Group => (b.status === "error" ? "fix" : b.status === "duplicate" ? "seen" : b.warnings.length ? "check" : "ready");

const SHOWN = 100;

interface BillsProps {
  preview: ImportPreview;
  chosen: Set<string>;
  onChoose: (keys: Set<string>) => void;
}

/** Every bill found in the file, ticked when it can be saved. */
export function Bills({ preview: { bills, summary: s }, chosen, onChoose }: BillsProps) {
  const [only, setOnly] = useState<"all" | Group>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const count = (g: Group) => bills.filter((b) => groupOf(b) === g).length;
  const rows = bills.filter((b) => only === "all" || groupOf(b) === only);
  const cut = all ? rows : rows.slice(0, SHOWN);
  const free = rows.filter((b) => b.status === "ok");
  const ticked = free.filter((b) => chosen.has(b.key)).length;

  const tick = (keys: string[], on: boolean) => {
    const next = new Set(chosen);
    for (const key of keys) if (on) next.add(key); else next.delete(key);
    onChoose(next);
  };

  const parts = [
    s.partsAligned && `${counted(jumlah(s.partsAligned), "part number")} matched to those already used on invoices or in the product list`,
    s.partsSuggest && `${jumlah(s.partsSuggest)} similar to another part but not changed`,
    s.partsNew && `${jumlah(s.partsNew)} not registered`,
  ].filter(Boolean).join(", ");

  return (
    <Tabs
      cards
      label="Check results"
      value={only}
      onChange={(key) => { setOnly(key as "all" | Group); setAll(false); }}
      tabs={[
        { key: "all", label: "All bills", count: bills.length, sub: `${counted(jumlah(s.rows), "row")}` },
        { key: "ready", label: "Ready to save", count: count("ready"), sub: "no remarks" },
        { key: "check", label: "Check first", count: count("check"), sub: "can be saved" },
        { key: "fix", label: "Needs fixing", count: count("fix"), sub: "fix in Excel" },
        { key: "seen", label: "Already imported", count: count("seen"), sub: "skipped" },
      ]}
    >
      <section className="panel" aria-label="Bills in the file">
        <div className="panel-head">
          <div>
            <h2 className="panel-title">Bills</h2>
            <p className="panel-note">{jumlah(s.linkedItems)} of {counted(jumlah(s.totalItems), "item")} linked to a Sales Order.{parts && ` ${parts}.`}</p>
          </div>
        </div>
        {rows.length === 0 ? <EmptyState title="No bills in this group" /> : (
          <div className="lines-wrap flush">
            <table className="lines lines-read bills">
              <thead>
                <tr>
                  <th scope="col"><TickAll some={ticked > 0 && ticked < free.length} on={free.length > 0 && ticked === free.length} disabled={free.length === 0} onChange={(on) => tick(free.map((b) => b.key), on)} /></th>
                  <th scope="col">Vendor</th><th scope="col">Date</th><th scope="col">Due date</th><th scope="col" className="num">Items</th><th scope="col" className="num">Total (Rp)</th><th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {cut.map((b) => <Bill key={b.key} bill={b} on={chosen.has(b.key)} open={open === b.key} onTick={(on) => tick([b.key], on)} onToggle={() => setOpen(open === b.key ? null : b.key)} />)}
              </tbody>
            </table>
          </div>
        )}
        {rows.length > cut.length && <div className="panel-foot"><Button variant="ghost" onClick={() => setAll(true)}>Show {jumlah(rows.length - cut.length)} more bills</Button></div>}
      </section>
    </Tabs>
  );
}

function TickAll({ some, on, disabled, onChange }: { some: boolean; on: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { if (box.current) box.current.indeterminate = some; }, [some]);
  return <input ref={box} type="checkbox" className="check" aria-label="Select all bills that can be saved" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />;
}

function Bill({ bill: b, on, open, onTick, onToggle }: { bill: PreviewBill; on: boolean; open: boolean; onTick: (on: boolean) => void; onToggle: () => void }) {
  const look = LOOK[groupOf(b)];
  const name = `${b.vendorName || "no vendor"}${b.invoiceNo ? `, invoice ${b.invoiceNo}` : ""}`;
  const said = [...b.errors, ...b.warnings];
  return (
    <Fragment>
      <tr>
        <td className="bill-tick"><input type="checkbox" className="check" aria-label={`Save bill ${name}`} disabled={b.status !== "ok"} checked={b.status === "ok" && on} onChange={(e) => onTick(e.target.checked)} /></td>
        <td className="bill-name">
          <button type="button" className="opener" aria-expanded={open} onClick={onToggle}>
            <ChevronRight aria-hidden="true" />
            <span className="min-w-0">{b.vendorName || <span className="text-danger">Vendor missing</span>}<span className="under">{b.invoiceNo || "no invoice number"}</span></span>
          </button>
        </td>
        <td data-label="Date"><div className="cell">{b.date ? tanggal(b.date) : <span className="text-danger">empty</span>}</div></td>
        <td data-label="Due date"><div className="cell">{tanggal(b.dueDate)}</div></td>
        <td data-label="Items" className="num"><div className="cell">{jumlah(b.items.length)}</div></td>
        <td data-label="Total (Rp)" className="num"><div className="cell strong">{nominal(b.grand)}{b.paidAmount > 0 && <span className="under">paid {nominal(b.paidAmount)}</span>}</div></td>
        <td data-label="Result"><div className="cell"><Badge tone={look.tone}>{look.label}</Badge></div></td>
      </tr>
      {open && (
        <tr>
          <td colSpan={7} className="full">
            <div className="log-detail">
              {said.length > 0 && <ul className={cn("points", b.errors.length > 0 && "text-danger")}>{said.map((m) => <li key={m}>{m}</li>)}</ul>}
              <div className="overflow-x-auto">
                <table className="plain">
                  <thead><tr><th scope="col">Item</th><th scope="col" className="num">Qty</th><th scope="col" className="num">Price before PPN</th><th scope="col" className="num">Subtotal</th><th scope="col">For order</th></tr></thead>
                  <tbody>{b.items.map((item) => <Item key={item.row} item={item} />)}</tbody>
                </table>
              </div>
              <p className="under">
                PPN {jumlah(b.ppn)}% {rupiah(b.tax)}.
                {b.pph > 0 && ` PPh 23 withheld ${rupiah(b.pph)}.`}
                {b.notes && ` Note: ${b.notes}`}
              </p>
            </div>
          </td>
        </tr>
      )}
    </Fragment>
  );
}

function Item({ item }: { item: PreviewItem }) {
  const { partMatch: part } = item;
  return (
    <tr>
      <td>
        {item.partNumber && <span className="code">{item.partNumber}</span>}{item.description}
        {item.originalPartNumber && <span className="under">The file says {item.originalPartNumber}</span>}
        {part.status === "suggest" && <span className="under">Similar number {part.suggestions.map((x) => x.partNumber).join(", ")}</span>}
        {part.status === "new" && <span className="under">Part number not registered</span>}
      </td>
      <td className="num whitespace-nowrap">{jumlah(item.qty)} {item.unit}</td>
      <td className="num whitespace-nowrap">{nominal(item.unitPrice)}</td>
      <td className="num whitespace-nowrap">{nominal(item.subtotal)}</td>
      <td>
        {item.soNumber ?? (item.soRef ? <span className="text-danger">{item.soRef} not found</span> : <span className="text-ink-3">none</span>)}
        {item.extraSoNumbers.length > 0 && <span className="under">also {item.extraSoNumbers.join(", ")}</span>}
      </td>
    </tr>
  );
}
