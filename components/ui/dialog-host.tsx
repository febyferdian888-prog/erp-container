"use client";

import { useEffect, useRef, useState } from "react";
import { connectDialog, type AskRequest } from "@/lib/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";

/** Mounted once in the shell; ask() and askText() from lib/dialog open it. */
export function DialogHost() {
  const ref = useRef<HTMLDialogElement>(null);
  const [request, setRequest] = useState<AskRequest | null>(null);
  const [text, setText] = useState("");

  useEffect(() => {
    connectDialog((next) => { setText(""); setRequest(next); });
    return () => connectDialog(null);
  }, []);

  useEffect(() => {
    if (request && !ref.current?.open) ref.current?.showModal();
  }, [request]);

  const finish = (value: string | null) => {
    request?.resolve(value);
    setRequest(null);
    ref.current?.close();
  };

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="ask-title"
      onCancel={(e) => { e.preventDefault(); finish(null); }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) finish(null); }}
    >
      {request && (
        <form className="dialog-body" onSubmit={(e) => { e.preventDefault(); finish(text.trim()); }}>
          <h2 id="ask-title" className="dialog-title">{request.title}</h2>
          {request.text && <p className="dialog-text whitespace-pre-line">{request.text}</p>}
          {request.input && (
            <label className="mt-4 block text-[13px] font-medium text-ink-2">
              {request.input.label}
              <Textarea className="mt-1.5" rows={3} required={!request.input.optional} autoFocus placeholder={request.input.placeholder} value={text} onChange={(e) => setText(e.target.value)} />
            </label>
          )}
          <div className="dialog-actions">
            <Button type="button" variant="outline" onClick={() => finish(null)}>Go back</Button>
            <Button type="submit" variant={request.tone === "danger" ? "destructive" : "default"} autoFocus={!request.input}>{request.confirm ?? "Continue"}</Button>
          </div>
        </form>
      )}
    </dialog>
  );
}
