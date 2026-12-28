"use client";

import { useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { Field } from "@/components/record/fields";
import { Arrows } from "@/components/record/steps";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { guessHeaderRow } from "@/lib/excel-parse";
import { counted, jumlah } from "@/lib/format";
import { readSheets, saveTemplate, type Sheets } from "@/lib/sheet-file";
import { cn } from "@/lib/utils";

const STAGES = ["Choose file", "Match columns", "Check", "Done"];

export const ImportStages = ({ at }: { at: number }) => (
  <div className="import-path">
    <Arrows label="Import steps" stages={STAGES.map((label, i) => ({ key: label, label, state: i < at ? "done" as const : i === at ? "now" as const : undefined }))} />
  </div>
);

type Columns<K extends string> = Partial<Record<K, number>>;

interface Opened<K extends string> {
  name: string;
  sheets: Sheets;
  sheet: string;
  header: number;
  columns: Columns<K>;
}

const NONE: unknown[][] = [];

/** The file being imported: its sheets, the row with column titles, and which column holds what. */
export function useSheetFile<K extends string>(detect: (titles: unknown[]) => Columns<K>) {
  const [file, setFile] = useState<Opened<K> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const lay = (next: Omit<Opened<K>, "columns">) => setFile({ ...next, columns: detect(next.sheets[next.sheet][next.header] ?? []) });

  const open = async (picked: File) => {
    // Dragging a file in skips the picker's own filter.
    if (!/\.(xlsx|xls|csv)$/i.test(picked.name)) {
      setError(`${picked.name} is not an Excel or CSV file. Save the data as .xlsx or .csv, then choose it again.`);
      return false;
    }
    setBusy(true);
    setError(null);
    try {
      const sheets = await readSheets(picked);
      const sheet = Object.keys(sheets).find((name) => sheets[name].length > 1);
      if (!sheet) {
        setError(`${picked.name} has no data. The file needs one row of column headings and at least one row of content.`);
        return false;
      }
      lay({ name: picked.name, sheets, sheet, header: guessHeaderRow(sheets[sheet]) });
      return true;
    } catch {
      setError(`${picked.name} could not be read. Make sure it is .xlsx, .xls, or .csv and not password protected.`);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const rows = file?.sheets[file.sheet] ?? NONE;
  return {
    file,
    rows,
    titles: file ? rows[file.header] ?? [] : [],
    error,
    busy,
    open,
    close: () => { setFile(null); setError(null); },
    toSheet: (sheet: string) => file && lay({ ...file, sheet, header: guessHeaderRow(file.sheets[sheet]) }),
    toHeader: (header: number) => file && lay({ ...file, header: Math.min(Math.max(0, header), rows.length - 1) }),
    toColumn: (key: K, at: number | undefined) => file && setFile({ ...file, columns: { ...file.columns, [key]: at } }),
  };
}

export type SheetFile<K extends string> = ReturnType<typeof useSheetFile<K>>;

export interface ColumnDef {
  key: string;
  label: string;
  required?: boolean;
  hint?: string;
}

const names = (defs: ColumnDef[]) => defs.map((d) => d.label).join(", ");

interface PickProps<K extends string> {
  of: SheetFile<K>;
  defs: ColumnDef[];
  note?: React.ReactNode;
  template: { fileName: string; sheet: string; rows: (string | number)[][] };
  onOpen: () => void;
}

/** Drop zone, plus what the file has to contain. */
export function FilePick<K extends string>({ of, defs, note, template, onOpen }: PickProps<K>) {
  const [over, setOver] = useState(false);
  const take = async (picked: File | undefined) => { if (picked && await of.open(picked)) onOpen(); };
  return (
    <>
      <label
        className="drop"
        data-over={over}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files[0]); }}
      >
        <FileSpreadsheet aria-hidden="true" />
        <span className="drop-name">{of.busy ? "Reading file…" : "Choose an Excel or CSV file"}</span>
        <span className="drop-note">You can also drag it into this box. Nothing is saved until you have checked it.</span>
        <input type="file" className="sr-only" accept=".xlsx,.xls,.csv" disabled={of.busy} onChange={(e) => { const picked = e.target.files?.[0]; e.target.value = ""; void take(picked); }} />
      </label>
      {of.error && <p className="note mx-4 mb-4" data-tone="danger" role="alert"><span>{of.error}</span></p>}
      <div className="panel-hint">
        <p><strong>Required:</strong> {names(defs.filter((d) => d.required))}.</p>
        <p><strong>Optional:</strong> {names(defs.filter((d) => !d.required))}.</p>
        {note && <p>{note}</p>}
        <p><button type="button" className="link" onClick={() => void saveTemplate(template.fileName, template.sheet, template.rows)}>Download a sample Excel file</button></p>
      </div>
    </>
  );
}

interface MatchProps<K extends string> {
  of: SheetFile<K>;
  defs: (ColumnDef & { key: K })[];
  onReplace: () => void;
}

/** Which column of the file fills which field; guessed from the titles, corrected by hand. */
export function ColumnMatch<K extends string>({ of, defs, onReplace }: MatchProps<K>) {
  const { file, titles, rows } = of;
  if (!file) return null;
  return (
    <section className="panel" aria-label="File columns">
      <div className="panel-head">
        <div className="min-w-0">
          <h2 className="panel-title wrap-anywhere">{file.name}</h2>
          <p className="panel-note">Columns were matched by their headings. Correct any that are wrong.</p>
        </div>
        <Button variant="outline" onClick={onReplace}>Change file</Button>
      </div>
      <div className="filters">
        <label className="filter-date">Sheet
          <Select value={file.sheet} onChange={(e) => of.toSheet(e.target.value)}>
            {Object.keys(file.sheets).map((name) => <option key={name}>{name}</option>)}
          </Select>
        </label>
        <label className="filter-date">Column headings are on row
          <Input type="number" className="w-20" min={1} max={rows.length} value={file.header + 1} onChange={(e) => of.toHeader((parseInt(e.target.value, 10) || 1) - 1)} />
        </label>
      </div>
      <div className="panel-body">
        <div className="fields">
          {defs.map((d) => (
            <Field key={d.key} label={d.label} required={d.required} hint={d.hint}>
              <Select value={file.columns[d.key] ?? ""} onChange={(e) => of.toColumn(d.key, e.target.value === "" ? undefined : Number(e.target.value))}>
                <option value="">Not in the file</option>
                {titles.map((title, i) => <option key={i} value={i}>{String(title || `Column ${i + 1}, no heading`)}</option>)}
              </Select>
            </Field>
          ))}
        </div>
      </div>
    </section>
  );
}

const SAMPLE = 5;

interface SampleProps<R> {
  rows: R[];
  columns: { label: string; num?: boolean; value: (row: R) => React.ReactNode }[];
}

/** The first rows as the app understood them, so a wrong column shows before anything is checked. */
export function Sample<R extends { row: number }>({ rows, columns }: SampleProps<R>) {
  return (
    <section className="panel" aria-label="Sample of what was read">
      <div className="panel-head">
        <div>
          <h2 className="panel-title">Sample of what was read</h2>
          <p className="panel-note">{rows.length > SAMPLE ? `First ${counted(SAMPLE, "row")} of ${jumlah(rows.length)}.` : `${counted(rows.length, "row")} read.`}</p>
        </div>
      </div>
      <div className="lines-wrap flush">
        <table className="lines lines-read lines-keep">
          <thead><tr><th scope="col" className="num">Row</th>{columns.map((c) => <th key={c.label} scope="col" className={cn(c.num && "num")}>{c.label}</th>)}</tr></thead>
          <tbody>
            {rows.slice(0, SAMPLE).map((row) => (
              <tr key={row.row}>
                <td className="num"><div className="cell text-ink-2">{row.row}</div></td>
                {columns.map((c) => <td key={c.label} className={cn(c.num && "num")}><div className="cell">{c.value(row) || <span className="text-ink-3">empty</span>}</div></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Stays at the bottom of the screen: what will happen, and the button that does it. */
export function DoBar({ note, progress, children }: { note: React.ReactNode; progress?: { done: number; of: number; noun: string }; children: React.ReactNode }) {
  return (
    <div className="do-bar">
      {progress ? (
        <div className="do-note">
          <p role="status">Saving {jumlah(progress.done)} of {jumlah(progress.of)} {progress.noun}. Do not close this page.</p>
          <progress className="progress" value={progress.done} max={progress.of} aria-label="Saving progress" />
        </div>
      ) : <p className="do-note">{note}</p>}
      {children}
    </div>
  );
}
