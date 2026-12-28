"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CHECK_FAILED, pathAfterLogin } from "@/lib/sign-in";
import { usePageTitle } from "@/lib/use-page-title";

const WRONG = "Wrong email or password. Check upper and lower case. Deactivated accounts cannot sign in either.";
const OFFLINE = "This device is not connected to the internet. Connect it, then try again.";

export default function LoginPage() {
  usePageTitle("Sign in");
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const password = useRef<HTMLInputElement>(null);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!navigator.onLine) { setError(OFFLINE); return; }
    const typed = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const answer = await signIn("credentials", { email: typed.get("email"), password: typed.get("password"), redirect: false }).catch(() => null);
    if (answer?.ok && !answer.error) {
      router.replace(pathAfterLogin());
      return;
    }
    setBusy(false);
    setError(answer?.error === "CredentialsSignin" ? WRONG : CHECK_FAILED);
    if (answer?.error === "CredentialsSignin") password.current?.select();
  };

  return (
    <div className="login">
      <div className="login-wall">
        <Image src="/logo-full.svg" alt="PT. MDA Amanah Sejahtera" width={253} height={87} priority className="login-logo" />
        <p className="login-line">Container procurement and fabrication</p>
      </div>
      <main className="login-side">
        <form className="login-form" onSubmit={(e) => void submit(e)}>
          <h1 className="login-title">Sign in to the ERP</h1>
          {error && (
            <p className="note" data-tone="danger" role="alert">
              <span>
                {error === CHECK_FAILED
                  ? <>The server cannot check your account yet. Your password is not the cause. Try again shortly, or check the <Link href="/health" className="font-semibold underline underline-offset-2">system status</Link>.</>
                  : error}
              </span>
            </p>
          )}
          <div className="login-field">
            <label htmlFor="email">Email</label>
            <Input id="email" name="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus />
          </div>
          <div className="login-field">
            <label htmlFor="password">Password</label>
            <div className="login-secret">
              <Input ref={password} id="password" name="password" type={visible ? "text" : "password"} autoComplete="current-password" autoCapitalize="none" spellCheck={false} required />
              <button type="button" aria-label={visible ? "Hide password" : "Show password"} title={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)}>
                {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              </button>
            </div>
          </div>
          <Button type="submit" size="lg" disabled={busy} aria-busy={busy}>{busy ? "Checking…" : "Sign in"}</Button>
          <p className="login-help">Forgot your password? Ask an Owner or Admin to reset it in Team &amp; roles.</p>
        </form>
      </main>
    </div>
  );
}
