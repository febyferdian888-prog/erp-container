"use client";

import { useState } from "react";
import Link from "next/link";
import { ColumnMatch, DoBar, FilePick, ImportStages, Sample, useSheetFile } from "@/components/import-kit";
import { usePermissions } from "@/components/permissions";
import { Stat, Stats } from "@/components/stat";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/state";
import { Badge } from "@/components/ui/status-badge";
import { Tabs } from "@/components/ui/tabs";
import { WorkPage } from "@/components/work";
import { counted, jumlah } from "@/lib/format";
import { buildMasterRows, detectMappingFor, FIELD_DEFS, TEMPLATE_ROWS, TYPE_INFO, type ImportType, type MasterPreview, type MasterRow, type RowAction } from "@/lib/master-import";
import { can } from "@/lib/rbac-shared";
import { expireRecords, renewChoices, request } from "@/lib/records";
import type { Tone } from "@/lib/status";
import { useUnsaved } from "@/lib/unsaved";
import { cn } from "@/lib/utils";

const TYPES = Object.keys(TYPE_INFO) as ImportType[];
const LIST: Record<ImportType, string> = { products: "/operational/products", customers: "/sales/customers", stock: "/supply-chain/stock" };
/** Rows per request; bigger ones risk running past the server's time limit. */
const CHUNK: Record<ImportType, number> = { products: 60, customers: 60, stock: 100 };
const SHOWN = 200;

const LOOK: Record<RowAction, { label: string; tone: Tone }> = {
  create: { label: "New", tone: "success" },
  update: { label: "Updated", tone: "info" },
  skip: { label: "Skipped", tone: "neutral" },
  error: { label: "Needs fixing", tone: "danger" },
};
const ACTIONS = Object.keys(LOOK) as RowAction[];

interface Applied {
  created: number;
  updated: number;
  stockRows: number;
}

interface Outcome extends Applied {
  /** Marks everything saved from one file, so a retry never counts stock twice. */
  batchId: string;
  left: MasterRow[];
}

const newBatch = () => `import-${Date.now()}`;

const post = <T,>(url: string, body: unknown) => request<T>(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export default function MasterImportPage() {
  const { me } = usePermissions();
  const allowed = TYPES.filter((t) => !me || can(me.perms, TYPE_INFO[t].areas, "edit"));
  const [picked, setPicked] = useState<ImportType | null>(null);
  const type = picked ?? allowed[0] ?? "products";
  const info = TYPE_INFO[type];
  const defs = FIELD_DEFS[type];

  const [step, setStep] = useState(0);
  const [options, setOptions] = useState<{ updateExisting: boolean; stockMode: "set" | "add" }>({ updateExisting: true, stockMode: "set" });
  const [preview, setPreview] = useState<MasterPreview | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [done, setDone] = useState<number | null>(null);

  const sheet = useSheetFile((titles) => detectMappingFor(type, titles));
  const { file, rows: raw } = sheet;
  const rows = file ? buildMasterRows(type, raw, file.header, file.columns) : [];
  const missing = file ? defs.filter((d) => d.required && file.columns[d.key] === undefined) : [];
  const used = file ? defs.filter((d) => file.columns[d.key] !== undefined) : [];
  const withStock = type === "stock" || file?.columns.qty !== undefined;
  const keep = new Set(preview?.rows.filter((r) => r.action === "create" || r.action === "update").map((r) => r.row));
  const wanted = rows.filter((r) => keep.has(r.row));
  useUnsaved(step === 1 || step === 2 || !!outcome?.left.length);

  const restart = () => { sheet.close(); setPreview(null); setOutcome(null); setError(null); setStep(0); };

  const check = async () => {
    setChecking(true);
    setError(null);
    try {
      setPreview(await post<MasterPreview>("/api/imports/master/preview", { type, rows, options }));
      setStep(2);
      window.scrollTo({ top: 0 });
    } catch (reason) {
      setError((reason as Error).message);
    }
    setChecking(false);
  };

  const save = async (todo: MasterRow[]) => {
    if (!preview || !file) return;
    const batchId = outcome?.batchId ?? newBatch();
    const total: Applied = { created: 0, updated: 0, stockRows: 0 };
    const left: MasterRow[] = [];
    setError(null);
    setDone(0);
    for (let i = 0; i < todo.length; i += CHUNK[type]) {
      const part = todo.slice(i, i + CHUNK[type]);
      try {
        const { applied } = await post<{ applied: Applied }>("/api/imports/master/commit", { type, rows: part, options, batchId });
        total.created += applied.created;
        total.updated += applied.updated;
        total.stockRows += applied.stockRows;
      } catch (reason) {
        left.push(...part);
        setError((reason as Error).message);
      }
      setDone(i + part.length);
    }
    // Writes the one line in the audit log; the rows themselves are already saved.
    await post("/api/imports/master/commit", {
      type, fileName: file.name, options, summary: { ...total, skipped: preview.summary.skip, errors: preview.summary.error + left.length, fileName: file.name },
    }).catch(() => null);
    expireRecords();
    void renewChoices();
    setOutcome({
      batchId,
      left,
      created: total.created + (outcome?.created ?? 0),
      updated: total.updated + (outcome?.updated ?? 0),
      stockRows: total.stockRows + (outcome?.stockRows ?? 0),
    });
    setDone(null);
    setStep(3);
    window.scrollTo({ top: 0 });
  };

  return (
    <WorkPage title="Import data" sub="Bring in products, customers, and opening stock from Excel or CSV." size="mid">
      <ImportStages at={step} />
      {me && allowed.length === 0 ? (
        <section className="panel"><EmptyState title="Your role cannot import data" text="Products and stock are imported by Purchasing or Operations, customers by Sales. Contact an admin if you need to do this." /></section>
      ) : step === 0 ? (
        <section className="panel" aria-label="Choose data and file">
          <fieldset className="choices">
            <legend className="sr-only">Data to import</legend>
            {allowed.map((t) => (
              <label key={t} className="choice">
                <input type="radio" name="type" checked={t === type} onChange={() => setPicked(t)} />
                <span className="choice-name">{TYPE_INFO[t].label}</span>
                <span className="choice-text">{TYPE_INFO[t].description}</span>
              </label>
            ))}
          </fieldset>
          <FilePick
            of={sheet}
            defs={defs}
            note={type === "stock" ? "The products must already be registered, so import products first." : undefined}
            template={{ fileName: info.templateName, sheet: info.label, rows: TEMPLATE_ROWS[type] }}
            onOpen={() => { setPreview(null); setError(null); setStep(1); }}
          />
        </section>
      ) : step === 1 ? (
        <>
          <ColumnMatch of={sheet} defs={defs} onReplace={restart} />
          {(type !== "stock" || withStock) && (
            <section className="panel" aria-label="How to save">
              <div className="panel-head"><h2 className="panel-title">How to save</h2></div>
              <div className="panel-body flags">
                {type !== "stock" && (
                  <label className="flag">
                    <input type="checkbox" className="check" checked={options.updateExisting} onChange={(e) => setOptions({ ...options, updateExisting: e.target.checked })} />
                    <span>Update {info.noun} that already exist<small>Only columns filled in the file are changed. Empty cells do not erase existing data.</small></span>
                  </label>
                )}
                {withStock && (
                  <fieldset>
                    <legend className="mb-1.5">Stock quantities in the file</legend>
                    <div className="options">
                      <label className="option"><input type="radio" name="stock" checked={options.stockMode === "set"} onChange={() => setOptions({ ...options, stockMode: "set" })} />Set as current stock</label>
                      <label className="option"><input type="radio" name="stock" checked={options.stockMode === "add"} onChange={() => setOptions({ ...options, stockMode: "add" })} />Add to current stock</label>
                    </div>
                    <p className="field-hint">For opening stock and physical counts, use &quot;Set as current stock&quot;.</p>
                  </fieldset>
                )}
              </div>
            </section>
          )}
          <Sample rows={rows} columns={used.map((d) => ({ label: d.label, num: d.number, value: (r: MasterRow) => show(r.values[d.key] ?? r.values[`${d.key}Raw`]) }))} />
          {error && <p className="note mt-3.5" data-tone="danger" role="alert"><span>{error}</span></p>}
          <DoBar note={missing.length ? <span className="text-danger">Not matched yet: {missing.map((d) => d.label).join(", ")}.</span> : "The data is checked first. Nothing has been saved."}>
            <Button disabled={checking || missing.length > 0 || rows.length === 0} aria-busy={checking} onClick={() => void check()}>{checking ? "Checking…" : `Check ${counted(jumlah(rows.length), "row")}`}</Button>
          </DoBar>
        </>
      ) : step === 2 && preview ? (
        <>
          <Checked preview={preview} type={type} />
          <DoBar
            note={wanted.length ? `${counted(jumlah(wanted.length), "row")} ready to save. Skipped rows and rows that need fixing are left out.` : "No rows need saving."}
            progress={done === null ? undefined : { done, of: wanted.length, noun: "rows" }}
          >
            <Button variant="outline" disabled={done !== null} onClick={() => setStep(1)}>Back</Button>
            <Button disabled={done !== null || wanted.length === 0} aria-busy={done !== null} onClick={() => void save(wanted)}>Save {counted(jumlah(wanted.length), "row")}</Button>
          </DoBar>
        </>
      ) : outcome && (
        <>
          {outcome.left.length > 0 && (
            <div className="note mb-3.5 items-center" data-tone="danger" role="alert">
              <span className="flex-1">{counted(jumlah(outcome.left.length), "row")} not saved. {error}</span>
              <Button variant="outline" disabled={done !== null} aria-busy={done !== null} onClick={() => void save(outcome.left)}>{done === null ? "Save the remaining rows" : "Saving…"}</Button>
            </div>
          )}
          <Stats>
            <Stat label="Added" value={jumlah(outcome.created)} />
            <Stat label="Updated" value={jumlah(outcome.updated)} />
            {(type === "stock" || outcome.stockRows > 0) && <Stat label="Stock movements recorded" value={jumlah(outcome.stockRows)} />}
          </Stats>
          <div className="flex flex-wrap gap-2">
            <Button asChild><Link href={LIST[type]}>Open list {info.noun === "stock rows" ? "stock" : info.noun}</Link></Button>
            <Button variant="outline" onClick={restart}>Import another file</Button>
          </div>
        </>
      )}
    </WorkPage>
  );
}

const show = (value: string | number | null | undefined) => (typeof value === "number" ? jumlah(value) : value);

/** What will happen to every row, before anything is written. */
function Checked({ preview, type }: { preview: MasterPreview; type: ImportType }) {
  const { summary } = preview;
  const [only, setOnly] = useState<"all" | RowAction>(summary.error ? "error" : "all");
  const [all, setAll] = useState(false);
  const rows = preview.rows.filter((r) => only === "all" || r.action === only);
  const cut = all ? rows : rows.slice(0, SHOWN);
  const coded = type !== "customers";
  return (
    <>
      {summary.newUnits.length + summary.newCategories.length > 0 && (
        <p className="note mb-3.5" data-tone="warning">
          <span>
            {summary.newUnits.length > 0 && <>New units to be created: <strong>{summary.newUnits.join(", ")}</strong>. </>}
            {summary.newCategories.length > 0 && <>New categories to be created: <strong>{summary.newCategories.join(", ")}</strong>. </>}
            If this is a typo, fix it in Excel and upload again.
          </span>
        </p>
      )}
      <Tabs
        cards
        label="Check results"
        value={only}
        onChange={(key) => { setOnly(key as "all" | RowAction); setAll(false); }}
        tabs={[{ key: "all", label: "All rows", count: summary.total }, ...ACTIONS.map((a) => ({ key: a, label: LOOK[a].label, count: summary[a] }))]}
      >
        <section className="panel" aria-label="Rows checked">
          {rows.length === 0 ? <EmptyState title="No rows in this group" /> : (
            <div className="lines-wrap flush">
              <table className="lines lines-read">
                <thead><tr><th scope="col">{coded ? "Product" : "Customer"}</th><th scope="col">Row</th><th scope="col">Action</th><th scope="col">What changes</th></tr></thead>
                <tbody>
                  {cut.map((r) => (
                    <tr key={r.row}>
                      <td><div className="cell">{coded && r.key && <span className="code">{r.key}</span>}{r.label || (coded ? "" : r.key) || <span className="text-ink-3">no name</span>}</div></td>
                      <td data-label="Row"><div className="cell text-ink-2">{r.row}</div></td>
                      <td data-label="Action"><div className="cell"><Badge tone={LOOK[r.action].tone}>{LOOK[r.action].label}</Badge></div></td>
                      <td data-label="What changes" className={cn(r.changes.length + r.messages.length === 0 && "blank")}>
                        <div className="cell">
                          {r.changes.map((c) => <span key={c} className="block">{c}</span>)}
                          {r.messages.map((m) => <span key={m} className={cn("block", r.action === "error" ? "text-danger" : "text-ink-2")}>{m}</span>)}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {rows.length > cut.length && <div className="panel-foot"><Button variant="ghost" onClick={() => setAll(true)}>Show {jumlah(rows.length - cut.length)} more rows</Button></div>}
        </section>
      </Tabs>
    </>
  );
}
