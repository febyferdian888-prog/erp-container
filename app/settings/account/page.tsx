"use client";

import { useRef, useState } from "react";
import { signOut } from "next-auth/react";
import { usePermissions } from "@/components/permissions";
import { Field } from "@/components/record/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/status-badge";
import { WorkPage } from "@/components/work";
import { MIN_PASSWORD_LENGTH, passwordProblem } from "@/lib/password";
import { request } from "@/lib/records";
import { useUnsaved } from "@/lib/unsaved";

const EMPTY = { current: "", next: "", again: "" };

export default function AccountPage() {
  const { me } = usePermissions();
  return (
    <WorkPage title="My account" size="narrow">
      <section className="panel" aria-label="Identity">
        <div className="who">
          <span className="avatar avatar-lg" aria-hidden="true">{(me?.name || me?.email || " ").charAt(0).toUpperCase()}</span>
          {me ? (
            <div className="min-w-0">
              <h2 className="who-name">{me.name || me.email}</h2>
              <p className="who-note">{me.email}</p>
              <p className="who-roles">{me.roles.map((role) => <Badge key={role}>{role}</Badge>)}</p>
            </div>
          ) : <div className="grid gap-2"><Skeleton className="h-5 w-40" /><Skeleton className="h-4 w-52" /></div>}
        </div>
        <p className="panel-hint">Name, email, and role are changed by an Owner or Admin in Team &amp; roles.</p>
      </section>
      <PasswordForm email={me?.email ?? ""} />
    </WorkPage>
  );
}

function PasswordForm({ email }: { email: string }) {
  const [typed, setTyped] = useState(EMPTY);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useUnsaved(Object.values(typed).some(Boolean));

  const weak = typed.next ? passwordProblem(typed.next, email) : null;
  const differs = typed.again !== "" && typed.again !== typed.next;
  const box = (key: keyof typeof EMPTY, autoComplete: string) => ({
    type: visible ? "text" : "password",
    autoComplete,
    value: typed[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => { setTyped({ ...typed, [key]: e.target.value }); setError(null); setDone(false); },
  });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (weak || typed.next !== typed.again) {
      form.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await request("/api/account/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currentPassword: typed.current, newPassword: typed.next }) });
      setTyped(EMPTY);
      setDone(true);
    } catch (reason) {
      setError((reason as Error).message);
    }
    setBusy(false);
  };

  return (
    <section className="panel" aria-label="Change password">
      <div className="panel-head">
        <div>
          <h2 className="panel-title">Change password</h2>
          <p className="panel-note">At least {MIN_PASSWORD_LENGTH} characters, with letters and numbers.</p>
        </div>
      </div>
      {error && <p className="note mx-4 mt-3" data-tone="danger" role="alert"><span>{error}</span></p>}
      {done && (
        <p className="note mx-4 mt-3" data-tone="success" role="status">
          <span>Password changed. It applies the next time you sign in. <button type="button" className="link" onClick={() => void signOut({ callbackUrl: "/auth/login" })}>Sign out and try it now</button></span>
        </p>
      )}
      <form ref={form} className="panel-form" onSubmit={(e) => void save(e)}>
        <input type="text" name="username" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />
        <div className="fields fields-1">
          <Field label="Current password" required><Input {...box("current", "current-password")} /></Field>
          <Field label="New password" required hint={weak && <span className="text-danger">{weak}.</span>}><Input {...box("next", "new-password")} aria-invalid={!!weak} /></Field>
          <Field label="Repeat new password" required hint={differs && <span className="text-danger">Does not match the new password yet.</span>}><Input {...box("again", "new-password")} aria-invalid={differs} /></Field>
        </div>
        <div className="panel-act">
          <label className="flag"><input type="checkbox" className="check" checked={visible} onChange={(e) => setVisible(e.target.checked)} />Show password</label>
          <Button type="submit" disabled={busy} aria-busy={busy}>{busy ? "Saving…" : "Change password"}</Button>
        </div>
      </form>
    </section>
  );
}
