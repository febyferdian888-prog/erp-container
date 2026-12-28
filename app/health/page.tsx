"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/status-badge";
import { jumlah } from "@/lib/format";
import { usePageTitle } from "@/lib/use-page-title";

interface Answer {
  app: boolean;
  db: boolean;
  dbMs?: number;
  at: Date;
}

async function ask(): Promise<Answer> {
  const res = await fetch("/api/health", { cache: "no-store" }).catch(() => null);
  const said = (await res?.json().catch(() => null)) as { ok: boolean; dbMs?: number } | null;
  return { app: !!said, db: !!said?.ok, dbMs: said?.dbMs, at: new Date() };
}

function summary({ app, db }: Answer) {
  if (!app) return { title: "The server cannot be reached", text: "Check the internet connection of this device. If other sites open normally, the server is the problem; tell the system administrator." };
  if (!db) return { title: "The database is not responding", text: "While this lasts, nobody can sign in or open data. Try again in a few minutes. If nothing changes, ask the system administrator to check the database." };
  return { title: "Everything is running", text: "The ERP is working as usual. If you still cannot sign in, check your email and password, or ask an Admin to reset your password." };
}

export default function StatusPage() {
  usePageTitle("System status");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(true);

  const check = useCallback(async () => {
    setBusy(true);
    setAnswer(await ask());
    setBusy(false);
  }, []);
  useEffect(() => { void check(); }, [check]);

  const said = answer && summary(answer);
  return (
    <main className="health">
      <Image src="/logo-mark.svg" alt="PT. MDA Amanah Sejahtera" width={99} height={24} priority />
      <section className="panel" aria-label="System status" aria-busy={busy}>
        <div className="health-head" role="status">
          <h1 className="page-title">{said?.title ?? "Checking the system…"}</h1>
          {said ? <p className="page-sub">{said.text}</p> : <Skeleton className="mt-2 h-4 w-3/4" />}
        </div>
        <dl className="health-rows">
          <div>
            <dt>Application</dt>
            <dd>{!answer ? <Skeleton className="h-5 w-20" /> : <Badge tone={answer.app ? "success" : "danger"}>{answer.app ? "Running" : "Not responding"}</Badge>}</dd>
          </div>
          <div>
            <dt>Database</dt>
            <dd>
              {!answer ? <Skeleton className="h-5 w-20" /> : !answer.app ? <Badge>Unknown</Badge> : (
                <>{answer.dbMs !== undefined && <span className="text-ink-2">responded in {jumlah(answer.dbMs)} ms</span>}<Badge tone={answer.db ? "success" : "danger"}>{answer.db ? "Connected" : "Not responding"}</Badge></>
              )}
            </dd>
          </div>
        </dl>
        <div className="health-foot">
          <p>{answer && `Checked at ${answer.at.toLocaleTimeString("en-GB")}`}</p>
          <Button variant="outline" disabled={busy} onClick={() => void check()}>{busy ? "Checking…" : "Check again"}</Button>
          <Button asChild variant="soft"><Link href="/auth/login">Go to sign in</Link></Button>
        </div>
      </section>
    </main>
  );
}
