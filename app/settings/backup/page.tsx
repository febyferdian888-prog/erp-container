"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TableSkeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { WorkPage } from "@/components/work";
import { daysPast, tanggalJam } from "@/lib/format";
import { useRecords } from "@/lib/records";
import { toast } from "@/lib/toast";

interface Dataset {
  key: string;
  label: string;
  group: string;
  /** Can be cut to a period. */
  dated: boolean;
}

interface Listing {
  canBackup: boolean;
  lastBackup: { at: string; by: string } | null;
  datasets: Dataset[];
}

const ALL = "all";
const REMIND_AFTER = 30;

async function save(dataset: string, period: { from: string; to: string }) {
  const query = new URLSearchParams({ dataset });
  if (period.from) query.set("from", period.from);
  if (period.to) query.set("to", period.to);
  const res = await fetch(`/api/export?${query}`);
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || `The server could not prepare the file (code ${res.status}). Try again shortly.`);
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? `erp-mda-${dataset}.xlsx`;
  link.click();
  URL.revokeObjectURL(url);
}

export default function BackupPage() {
  const { data, error, reload } = useRecords<Listing>("/api/export?list=1");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const reversed = !!from && !!to && from > to;

  const download = async (key: string) => {
    setBusy(key);
    try {
      await save(key, key === ALL ? { from: "", to: "" } : { from, to });
      if (key === ALL) reload();
    } catch (reason) {
      toast.error((reason as Error).message);
    }
    setBusy(null);
  };

  const groups = [...new Set(data?.datasets.map((d) => d.group))];

  return (
    <WorkPage title="Download data" sub="Every download is an Excel file and is recorded in the audit log." size="narrow">
      {!data && <section className="panel">{error ? <ErrorState text={error} onRetry={reload} /> : <TableSkeleton rows={6} cols={3} />}</section>}

      {data?.canBackup && (
        <section className="panel" aria-label="Full backup">
          <div className="panel-head">
            <div className="min-w-0">
              <h2 className="panel-title">Full backup</h2>
              <p className="panel-note">One file with all data, one sheet for each data type.</p>
            </div>
            <Button disabled={!!busy} aria-busy={busy === ALL} onClick={() => void download(ALL)}><Download aria-hidden="true" />{busy === ALL ? "Preparing…" : "Download backup"}</Button>
          </div>
          <div className="panel-body"><LastBackup of={data.lastBackup} /></div>
          <p className="panel-hint">Attachment contents and passwords are not included. This file holds prices and customer data, so keep it where only authorised people can open it. Restoring data from it must be done by the system administrator.</p>
        </section>
      )}

      {data && groups.length > 0 && (
        <section className="panel" aria-label="One data type">
          <div className="panel-head">
            <div className="min-w-0">
              <h2 className="panel-title">One data type</h2>
              <p className="panel-note">Leave the dates empty to download everything. Customers, vendors, items, and HR data are not limited by date.</p>
            </div>
          </div>
          <div className="filters">
            <label className="filter-date">From<Input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="filter-date">To<Input type="date" value={to} min={from || undefined} aria-invalid={reversed} onChange={(e) => setTo(e.target.value)} /></label>
            {reversed && <p className="text-danger" role="alert">The end date is earlier than the start date.</p>}
          </div>
          <dl className="sets">
            {groups.map((group) => (
              <div key={group}>
                <dt>{group}</dt>
                <dd>
                  {data.datasets.filter((d) => d.group === group).map((d) => (
                    <Button key={d.key} variant="outline" disabled={!!busy || reversed} aria-busy={busy === d.key} onClick={() => void download(d.key)}>
                      <Download aria-hidden="true" />{busy === d.key ? "Preparing…" : d.label}
                    </Button>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </WorkPage>
  );
}

function LastBackup({ of: last }: { of: Listing["lastBackup"] }) {
  const old = !last || daysPast(last.at) > REMIND_AFTER;
  return (
    <p className="note" data-tone={old ? "warning" : "success"}>
      <span>
        {last ? `Last downloaded ${tanggalJam(last.at)} by ${last.by}.` : "Never downloaded."}
        {old && " Save a new backup once a month."}
      </span>
    </p>
  );
}
