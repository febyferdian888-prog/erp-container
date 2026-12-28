import Link from "next/link";
import { cn } from "@/lib/utils";

interface Props {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: "danger";
  /** The list behind the number. */
  href?: string;
}

export const Stats = ({ children }: { children: React.ReactNode }) => <div className="counts">{children}</div>;

/** One number with its name; a link when there is a list behind it. */
export function Stat({ label, value, sub, tone, href }: Props) {
  const inside = (
    <>
      <span className="count-label">{label}</span>
      <span className={cn("count-value", tone === "danger" && "text-danger")}>{value}</span>
      {sub && <span className="count-sub">{sub}</span>}
    </>
  );
  return href ? <Link className="count" href={href}>{inside}</Link> : <div className="count">{inside}</div>;
}
