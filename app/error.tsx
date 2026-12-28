"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function PageError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);

  return (
    <div className="state" role="alert">
      <p className="state-title">This page could not be displayed</p>
      <p className="state-text">Your data has not changed. Try opening it again; if it still fails, send this code to your admin: {error.digest ?? error.message}</p>
      <div className="state-actions">
        <Button onClick={retry}>Reopen page</Button>
        <Button asChild variant="outline"><Link href="/">Back to home</Link></Button>
      </div>
    </div>
  );
}
