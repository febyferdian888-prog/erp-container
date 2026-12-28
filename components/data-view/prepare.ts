import { bulan, jumlah, nominal, tanggal } from "@/lib/format";
import type { Cell, Column, DataViewProps, FilterSection, GroupBy, Row } from "./types";

const DAY = 86_400_000;

export function sectionsOf<T extends Row>({ status, date, filters = [] }: Pick<DataViewProps<T>, "status" | "date" | "filters">): FilterSection<T>[] {
  const out: FilterSection<T>[] = [];
  if (status) out.push({ label: "Status", options: status.options.map((o) => ({ key: o.key, label: o.label, test: (row: T) => status.of(row) === o.key })) });
  out.push(...filters);
  if (date) {
    const now = new Date();
    const month = (offset: number) => new Date(now.getFullYear(), now.getMonth() + offset, 1).getTime();
    const between = (from: number, to: number) => (row: T) => {
      const at = date.of(row);
      if (!at) return false;
      const time = new Date(at).getTime();
      return time >= from && time < to;
    };
    out.push({
      label: date.label,
      options: [
        { key: "30-hari", label: "Last 30 days", test: between(now.getTime() - 30 * DAY, Infinity) },
        { key: "bulan-ini", label: "This month", test: between(month(0), month(1)) },
        { key: "bulan-lalu", label: "Last month", test: between(month(-1), month(0)) },
        { key: "tahun-ini", label: `Year ${now.getFullYear()}`, test: between(new Date(now.getFullYear(), 0, 1).getTime(), new Date(now.getFullYear() + 1, 0, 1).getTime()) },
        { key: "tahun-lalu", label: `Year ${now.getFullYear() - 1}`, test: between(new Date(now.getFullYear() - 1, 0, 1).getTime(), new Date(now.getFullYear(), 0, 1).getTime()) },
      ],
    });
  }
  return out;
}

export function groupsOf<T extends Row>({ status, date, groups = [] }: Pick<DataViewProps<T>, "status" | "date" | "groups">): GroupBy<T>[] {
  const out: GroupBy<T>[] = [];
  if (status) {
    const index = new Map(status.options.map((o, i) => [o.key, i]));
    const label = new Map(status.options.map((o) => [o.key, o]));
    out.push({
      key: "status",
      label: "Status",
      of: (row) => label.get(status.of(row))?.label ?? status.of(row),
      rank: (row) => index.get(status.of(row)) ?? 99,
      tone: (row) => label.get(status.of(row))?.tone ?? "neutral",
    });
  }
  out.push(...groups);
  if (date) {
    out.push({
      key: "bulan",
      label: `Month (${date.label.toLowerCase()})`,
      of: (row) => bulan(date.of(row)) || "No date",
      rank: (row) => {
        const at = date.of(row);
        if (!at) return Infinity;
        const d = new Date(at);
        return -(d.getFullYear() * 12 + d.getMonth());
      },
    });
  }
  return out;
}

const text = new Intl.Collator("id", { numeric: true, sensitivity: "base" });

export function sortRows<T>(rows: T[], column: Column<T> | undefined, down: boolean) {
  if (!column) return rows;
  const numeric = column.kind === "money" || column.kind === "number";
  const blank = (v: Cell) => v === null || v === undefined || v === "";
  return [...rows].sort((a, b) => {
    const x = column.value(a);
    const y = column.value(b);
    if (blank(x) || blank(y)) return Number(blank(x)) - Number(blank(y));
    const order = numeric ? Number(x) - Number(y) : text.compare(String(x), String(y));
    return down ? -order : order;
  });
}

export interface Bucket<T> {
  label: string;
  rows: T[];
  sample: T;
}

export function bucketRows<T>(rows: T[], by: GroupBy<T>): Bucket<T>[] {
  const buckets = new Map<string, Bucket<T>>();
  for (const row of rows) {
    const label = by.of(row) || "Not filled in";
    const bucket = buckets.get(label);
    if (bucket) bucket.rows.push(row);
    else buckets.set(label, { label, rows: [row], sample: row });
  }
  return [...buckets.values()].sort((a, b) => (by.rank ? by.rank(a.sample) - by.rank(b.sample) : text.compare(a.label, b.label)));
}

export const total = <T,>(rows: T[], column: Column<T>) => rows.reduce((sum, row) => sum + Number(column.value(row) ?? 0), 0);

export const heading = <T,>(column: Column<T>) => (column.kind === "money" ? `${column.label} (Rp)` : column.label);

export function plain<T>(column: Column<T>, row: T): string {
  const v = column.value(row);
  if (v === null || v === undefined || v === "") return "";
  if (column.kind === "money") return nominal(v);
  if (column.kind === "number") return jumlah(v);
  if (column.kind === "date") return tanggal(String(v));
  return String(v);
}
