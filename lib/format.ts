import { daysPast } from "@/lib/due";

export { daysPast };

const full = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const whole = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const dayTime = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const month = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" });

type Num = number | string | null | undefined;
type When = string | Date | null | undefined;

const num = (v: Num) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const date = (v: When) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};
const minus = (n: number, text: string) => (n < 0 ? `-${text}` : text);

/** Exact amount for documents: Rp 559.498,32, or Rp 1.250.000 when there are no cents. */
export function rupiah(v: Num) {
  const sen = Math.round(num(v) * 100);
  return minus(sen, `Rp\u00a0${(sen % 100 ? cents : whole).format(Math.abs(sen) / 100)}`);
}

/** Whole rupiah without the prefix, for table columns whose header names the currency. */
export const nominal = (v: Num) => whole.format(num(v));

/** Short amount for counters: Rp 1,25 bn */
export function rupiahShort(v: Num) {
  const n = num(v);
  const a = Math.abs(n);
  const cut = (x: number, digits: number) => x.toLocaleString("id-ID", { maximumFractionDigits: digits });
  if (a >= 1e9) return minus(n, `Rp\u00a0${cut(a / 1e9, 2)}\u00a0bn`);
  if (a >= 1e6) return minus(n, `Rp ${cut(a / 1e6, 1)} mn`);
  return minus(n, `Rp\u00a0${whole.format(a)}`);
}

/** Whole percent. 100 means nothing is left and 0 means nothing is there, so 837 of 838 reads 99. */
export function percentOf(part: number, all: number) {
  if (!(all > 0) || !(part > 0)) return 0;
  return all - part < 1e-6 ? 100 : Math.min(99, Math.max(1, Math.round((part / all) * 100)));
}

/** "1 item", "5 items"; the count may already be written out, such as "1.250". */
export const counted = (n: number | string, noun: string) => `${n} ${noun}${String(n) === "1" ? "" : "s"}`;

/** Quantity with up to two decimals. */
export const jumlah = (v: Num) => full.format(num(v));

export const tanggal = (v: When) => { const d = date(v); return d ? day.format(d) : ""; };
export const tanggalJam = (v: When) => { const d = date(v); return d ? dayTime.format(d) : ""; };
export const bulan = (v: When) => { const d = date(v); return d ? month.format(d) : ""; };

/** Value for <input type="date">, in local time. */
export function isoDate(v: When = new Date()) {
  const d = date(v);
  if (!d) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "Lewat 3 hari", "Hari ini", or "5 hari lagi". */
export function dueText(v: When) {
  const n = daysPast(v);
  return n > 0 ? `${counted(n, "day")} late` : n === 0 ? "Today" : `${counted(-n, "day")} left`;
}

/** Moves a "2026-12-28" date by whole days. */
export function addDays(iso: string, days: number) {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + days)).toISOString().slice(0, 10) : "";
}

/** Whole days from one "2026-12-28" date to another; null when either is incomplete or the order is reversed. */
export function daysBetween(from: string, to: string) {
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  return Number.isFinite(days) && days >= 0 ? Math.round(days) : null;
}
