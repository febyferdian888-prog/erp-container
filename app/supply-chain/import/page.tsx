"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ColumnMatch, DoBar, FilePick, ImportStages, Sample, useSheetFile } from "@/components/import-kit";
import { Stat, Stats } from "@/components/stat";
import { Button } from "@/components/ui/button";
import { NumberInput } from "@/components/ui/number-input";
import { EmptyState } from "@/components/ui/state";
import { WorkPage } from "@/components/work";
import { buildRows, detectMapping, FIELDS, type FieldKey } from "@/lib/excel-parse";
import { counted, jumlah, rupiah, tanggal } from "@/lib/format";
import { normName } from "@/lib/name-utils";
import type { ImportPreview } from "@/lib/purchase-import";
import { expireRecords, renewChoices, request } from "@/lib/records";
import { useUnsaved } from "@/lib/unsaved";
import { Bills, Vendors, type Supplier } from "./check";

const CHUNK = 20;

const TEMPLATE: (string | number)[][] = [
  ["Date", "Vendor", "Vendor Invoice No.", "Part Number", "Description", "Qty", "Unit", "Unit Price", "PPN (%)", "Due Date", "Customer PO No.", "Payment Date", "Amount Paid", "Note", "Sales Order No."],
  ["2026-03-05", "PT. Example Vendor", "INV-0001", "6745-71-5120", "TUBE", 2, "pcs", 1300000, 11, "2026-04-04", "PO0126020852", "", "", "", "SO-2026-0001 / SO-2026-0002"],
];

interface Result {
  vendorName: string;
  invoiceNo: string;
  status: "created" | "skipped" | "failed";
  billNumber?: string;
  reason?: string;
}

const post = <T,>(url: string, body: unknown) => request<T>(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export default function PurchaseImportPage() {
  const [step, setStep] = useState(0);
  const [reading, setReading] = useState({ fillDown: true, pricesIncludePpn: false, defaultPpn: 11, defaultDueDays: 30 });
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [vendors, setVendors] = useState<Record<string, string>>({});
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [outcome, setOutcome] = useState<{ results: Result[]; vendors: number; left: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  useUnsaved(step === 1 || step === 2);

  const sheet = useSheetFile<FieldKey>(detectMapping);
  const { file, rows: raw } = sheet;
  const rows = useMemo(() => (file ? buildRows(raw, file.header, file.columns, reading.fillDown) : []), [file, raw, reading.fillDown]);
  const missing = file ? FIELDS.filter((d) => d.required && file.columns[d.key] === undefined).map((d) => d.label) : [];
  if (file && file.columns.unitPrice === undefined && file.columns.amount === undefined) missing.push("Unit price or Line total");

  const bills = preview?.bills.filter((b) => b.status === "ok" && chosen.has(b.key)) ?? [];
  const total = bills.reduce((sum, b) => sum + b.grand, 0);

  const restart = () => { sheet.close(); setPreview(null); setOutcome(null); setError(null); setStep(0); };

  const check = async () => {
    setChecking(true);
    setError(null);
    try {
      const { defaultPpn, pricesIncludePpn, defaultDueDays } = reading;
      const [found, known] = await Promise.all([
        post<ImportPreview>("/api/imports/purchases/preview", { rows, options: { defaultPpn, pricesIncludePpn, defaultDueDays } }),
        request<Supplier[]>("/api/suppliers"),
      ]);
      setPreview(found);
      setSuppliers(known);
      setVendors(Object.fromEntries(found.vendors.map((v) => [normName(v.name), v.supplierId ?? ""])));
      setChosen(new Set(found.bills.filter((b) => b.status === "ok").map((b) => b.key)));
      setStep(2);
      window.scrollTo({ top: 0 });
    } catch (reason) {
      setError((reason as Error).message);
    }
    setChecking(false);
  };

  const save = async () => {
    const results: Result[] = [];
    let added = 0;
    setError(null);
    setDone(0);
    try {
      for (let i = 0; i < bills.length; i += CHUNK) {
        const part = bills.slice(i, i + CHUNK).map((b) => ({
          vendorName: b.vendorName,
          supplierId: vendors[normName(b.vendorName)] || null,
          invoiceNo: b.invoiceNo,
          date: b.date,
          dueDate: b.dueDate,
          ppn: b.ppn,
          pph: b.pph,
          notes: b.notes,
          paidDate: b.paidDate,
          paidAmount: b.paidAmount,
          items: b.items.map(({ partNumber, description, qty, unit, unitPrice, soId, notes }) => ({ partNumber, description, qty, unit, unitPrice, soId, notes })),
        }));
        const answer = await post<{ results: Result[]; suppliersCreated: number }>("/api/imports/purchases/commit", { bills: part });
        results.push(...answer.results);
        added += answer.suppliersCreated;
        setDone(i + part.length);
      }
    } catch (reason) {
      setError((reason as Error).message);
    }
    expireRecords();
    void renewChoices();
    setOutcome({ results, vendors: added, left: bills.length - results.length });
    setDone(null);
    setStep(3);
    window.scrollTo({ top: 0 });
  };

  return (
    <WorkPage title="Import purchase summary" sub="Bring in vendor bills from Excel or CSV, with their payments. The data is checked before anything is saved." size="mid">
      <ImportStages at={step} />
      {step === 0 ? (
        <section className="panel" aria-label="Choose file">
          <FilePick
            of={sheet}
            defs={FIELDS}
            note="One row holds one item. Rows with the same vendor and invoice number are combined into one bill. Prices may be unit prices or line totals."
            template={{ fileName: "sample-purchase-summary.xlsx", sheet: "Purchasing", rows: TEMPLATE }}
            onOpen={() => { setPreview(null); setError(null); setStep(1); }}
          />
        </section>
      ) : step === 1 ? (
        <>
          <ColumnMatch of={sheet} defs={FIELDS} onReplace={restart} />
          <section className="panel" aria-label="How to read it">
            <div className="panel-head"><h2 className="panel-title">How to read it</h2></div>
            <div className="panel-body flags">
              <label className="flag">
                <input type="checkbox" className="check" checked={reading.fillDown} onChange={(e) => setReading({ ...reading, fillDown: e.target.checked })} />
                <span>Fill empty cells from the row above<small>For files where the date, vendor, and invoice number appear only on the first row of each bill.</small></span>
              </label>
              <label className="flag">
                <input type="checkbox" className="check" checked={reading.pricesIncludePpn} onChange={(e) => setReading({ ...reading, pricesIncludePpn: e.target.checked })} />
                <span>Prices in the file include PPN<small>PPN is taken out first, so the saved price is before PPN.</small></span>
              </label>
              <div className="flag-pair">
                <label>PPN if the column is missing (%)<NumberInput value={reading.defaultPpn} max={100} onValue={(defaultPpn) => setReading({ ...reading, defaultPpn })} /></label>
                <label>Due date if empty (days)<NumberInput value={reading.defaultDueDays} max={365} onValue={(defaultDueDays) => setReading({ ...reading, defaultDueDays })} /></label>
              </div>
            </div>
          </section>
          <Sample
            rows={rows}
            columns={[
              { label: "Date", value: (r) => (r.date ? tanggal(r.date) : r.dateRaw && <span className="text-danger">{r.dateRaw}</span>) },
              { label: "Vendor", value: (r) => r.vendor },
              { label: "Vendor invoice", value: (r) => r.invoiceNo },
              { label: "Item", value: (r) => r.description },
              { label: "Qty", num: true, value: (r) => r.qty !== null && jumlah(r.qty) },
              { label: "Price", num: true, value: (r) => (r.unitPrice !== null ? rupiah(r.unitPrice) : r.amount !== null && `${rupiah(r.amount)} (total)`) },
              { label: "For order", value: (r) => r.soNumber || r.soRef },
            ]}
          />
          {error && <p className="note mt-3.5" data-tone="danger" role="alert"><span>{error}</span></p>}
          <DoBar note={missing.length ? <span className="text-danger">Not matched yet: {missing.join(", ")}.</span> : "The data is checked first. Nothing has been saved."}>
            <Button disabled={checking || missing.length > 0 || rows.length === 0} aria-busy={checking} onClick={() => void check()}>{checking ? "Checking…" : `Check ${counted(jumlah(rows.length), "row")}`}</Button>
          </DoBar>
        </>
      ) : step === 2 && preview ? (
        <>
          <Vendors of={preview.vendors} suppliers={suppliers} chosen={vendors} onChoose={(name, id) => setVendors({ ...vendors, [name]: id })} />
          <Bills preview={preview} chosen={chosen} onChoose={setChosen} />
          <DoBar
            note={bills.length ? <><strong>{counted(jumlah(bills.length), "bill")}, {rupiah(total)}</strong> including PPN. Once saved they go straight into payables and the journals.</> : "No bills selected."}
            progress={done === null ? undefined : { done, of: bills.length, noun: "bills" }}
          >
            <Button variant="outline" disabled={done !== null} onClick={() => setStep(1)}>Back</Button>
            <Button disabled={done !== null || bills.length === 0} aria-busy={done !== null} onClick={() => void save()}>Save {counted(jumlah(bills.length), "bill")}</Button>
          </DoBar>
        </>
      ) : outcome && <Finished {...outcome} error={error} onAgain={restart} />}
    </WorkPage>
  );
}

function Finished({ results, vendors, left, error, onAgain }: { results: Result[]; vendors: number; left: number; error: string | null; onAgain: () => void }) {
  const count = (status: Result["status"]) => results.filter((r) => r.status === status).length;
  const rest = results.filter((r) => r.status !== "created");
  return (
    <>
      {left > 0 && (
        <p className="note mb-3.5" data-tone="danger" role="alert"><span>Saving stopped partway, {counted(jumlah(left), "bill")} not saved. {error} Upload the same file again; bills already saved will not be duplicated.</span></p>
      )}
      <Stats>
        <Stat label="Bills saved" value={jumlah(count("created"))} />
        <Stat label="Skipped because they already exist" value={jumlah(count("skipped"))} />
        <Stat label="Failed" value={jumlah(count("failed"))} tone={count("failed") ? "danger" : undefined} />
        <Stat label="New vendors created" value={jumlah(vendors)} />
      </Stats>
      <section className="panel" aria-label="Not saved">
        {rest.length === 0 ? (
          <EmptyState title={left ? "Partly saved" : "All selected bills saved"} text="Check a few of them in the vendor bill list before importing another file." />
        ) : (
          <>
            <div className="panel-head"><h2 className="panel-title">Not saved</h2></div>
            <div className="lines-wrap flush">
              <table className="lines lines-read">
                <thead><tr><th scope="col">Vendor</th><th scope="col">Vendor invoice</th><th scope="col">Reason</th></tr></thead>
                <tbody>{rest.map((r, i) => <tr key={i}><td><div className="cell">{r.vendorName}</div></td><td data-label="Vendor invoice"><div className="cell">{r.invoiceNo || <span className="text-ink-3">no number</span>}</div></td><td data-label="Reason"><div className="cell">{r.reason}</div></td></tr>)}</tbody>
              </table>
            </div>
          </>
        )}
      </section>
      <div className="mt-3.5 flex flex-wrap gap-2">
        <Button asChild><Link href="/supply-chain/bills">Open vendor bill list</Link></Button>
        <Button asChild variant="outline"><Link href="/reports/sales?tab=margin">View sales margin</Link></Button>
        <Button variant="outline" onClick={onAgain}>Import another file</Button>
      </div>
    </>
  );
}
