import { STATUS, statusInfo, type StatusInfo, type StatusKind, type Tone } from "@/lib/status";

export function Badge({ tone = "neutral", children, title }: { tone?: Tone; children: React.ReactNode; title?: string }) {
  return <span className="badge" data-tone={tone} title={title}>{children}</span>;
}

function anyKind(status: string): StatusInfo {
  for (const table of Object.values(STATUS)) {
    const found = (table as Record<string, StatusInfo>)[status];
    if (found) return found;
  }
  return { label: status.replace(/_/g, " "), tone: "neutral" };
}

export function StatusBadge({ kind, status, label }: { kind?: StatusKind; status: string; label?: string }) {
  const info = kind ? statusInfo(kind, status) : anyKind(status);
  return <Badge tone={info.tone}>{label ?? info.label}</Badge>;
}
