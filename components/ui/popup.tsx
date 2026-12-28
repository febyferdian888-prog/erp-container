"use client";

import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

function useModal() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return ref;
}

interface PopupProps {
  title: string;
  text?: React.ReactNode;
  confirm: string;
  /** Saves what was filled in; the window closes once it answers true. */
  onSave: () => Promise<boolean>;
  onClose: () => void;
  children: React.ReactNode;
}

/** A few fields over the page, for a change that does not need a page of its own. */
export function Popup({ title, text, confirm, onSave, onClose, children }: PopupProps) {
  const ref = useModal();
  const id = useId();
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    if (await onSave()) onClose();
    else setBusy(false);
  };

  return (
    <dialog ref={ref} className="dialog" aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <form className="dialog-body" onSubmit={(e) => void save(e)}>
        <h2 id={id} className="dialog-title">{title}</h2>
        {text && <p className="dialog-text">{text}</p>}
        <div className="fields fields-1 mt-4">{children}</div>
        <div className="dialog-actions">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy} aria-busy={busy}>{busy ? "Saving…" : confirm}</Button>
        </div>
      </form>
    </dialog>
  );
}

/** Panel along the right edge: details of one row while the list stays in view. */
export function Drawer({ title, onClose, children }: { title: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  const ref = useModal();
  const id = useId();
  return (
    <dialog ref={ref} className="detail" aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="detail-inner">
        <header className="detail-head">
          <h2 id={id} className="dialog-title">{title}</h2>
          <Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={onClose}><X aria-hidden="true" /></Button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
