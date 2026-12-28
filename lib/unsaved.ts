"use client";

import { useEffect } from "react";
import { ask } from "@/lib/dialog";

const holders = new Set<symbol>();

/** Marks the page as holding typed work that is not saved yet. */
export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const holder = Symbol();
    holders.add(holder);
    return () => { holders.delete(holder); };
  }, [dirty]);
}

export const hasUnsaved = () => holders.size > 0;

/** Resolves to true when it is fine to leave: nothing typed, or the user agreed to lose it. */
export async function mayLeave() {
  if (!hasUnsaved()) return true;
  const leave = await ask({
    title: "Unsaved changes",
    text: "If you leave this page now, what you just typed is lost.",
    confirm: "Leave without saving",
    tone: "danger",
  });
  if (leave) holders.clear();
  return leave;
}
