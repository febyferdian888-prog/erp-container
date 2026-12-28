"use client";

import { Button } from "@/components/ui/button";

export function EmptyState({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) {
  return (
    <div className="state">
      <p className="state-title">{title}</p>
      {text && <p className="state-text">{text}</p>}
      {children && <div className="state-actions">{children}</div>}
    </div>
  );
}

export function ErrorState({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div className="state" role="alert">
      <p className="state-title">The data cannot be shown yet</p>
      <p className="state-text">{text}</p>
      {onRetry && <div className="state-actions"><Button variant="outline" onClick={onRetry}>Reload</Button></div>}
    </div>
  );
}
