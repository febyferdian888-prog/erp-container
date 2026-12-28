"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { dismiss, subscribe, type ToastMessage } from "@/lib/toast";

const ICON = { success: CheckCircle2, danger: AlertCircle, neutral: Info };

export function ToastRegion() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  useEffect(() => subscribe(setToasts), []);

  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => {
        const Icon = ICON[t.tone];
        return (
          <div className="toast" data-tone={t.tone} key={t.id}>
            <Icon size={17} aria-hidden="true" />
            <span className="flex-1">{t.text}</span>
            <button type="button" onClick={() => dismiss(t.id)} aria-label="Close notification"><X size={15} /></button>
          </div>
        );
      })}
    </div>
  );
}
