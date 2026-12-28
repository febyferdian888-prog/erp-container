import Link from "next/link";

export interface BarRow {
  key: string;
  label: string;
  value: number;
  note?: string;
  href?: string;
}

/** Amounts compared with each other: one bar per row, the longest fills the width. */
export function BarList({ rows, format }: { rows: BarRow[]; format: (n: number) => string }) {
  const most = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.key}>
          <span className="bars-name">{r.href ? <Link className="link" href={r.href}>{r.label}</Link> : r.label}</span>
          <span className="bars-value">{format(r.value)}</span>
          <span className="bars-track" aria-hidden="true"><span style={{ width: `${Math.max((r.value / most) * 100, r.value > 0 ? 0.6 : 0)}%` }} /></span>
          {r.note && <span className="bars-note">{r.note}</span>}
        </li>
      ))}
    </ul>
  );
}
