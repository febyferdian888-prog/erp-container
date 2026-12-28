"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { send, useCompany, warm } from "@/lib/records";
import { toast } from "@/lib/toast";
import { useUnsaved } from "@/lib/unsaved";
import { complete } from "@/lib/validity";

type KeysOf<D, V> = { [K in keyof D]-?: D[K] extends V ? K : never }[keyof D] & string;
type TextEvent = React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>;

interface Options<D extends object, R extends { id: string }> {
  /** Collection endpoint, for example /api/customers. */
  api: string;
  /** List page this record belongs to, for example /sales/customers. */
  list: string;
  /** What the toast calls it, for example "Pelanggan". */
  noun: string;
  record?: R;
  make: (record?: R) => D;
  body: (draft: D) => Record<string, unknown>;
  /** Returns what is still wrong, in a sentence, or nothing when the draft can be saved. */
  check?: (draft: D) => string | undefined;
  /** False for records that do not belong to a company directly. */
  scoped?: boolean;
  /** False when a saved record has no page of its own, so saving returns to the list. */
  paged?: boolean;
}

/** State of one record on screen: what was typed, whether it is saved, and how to save it. */
export function useRecordForm<D extends object, R extends { id: string; companyId?: string }>({ api, list, noun, record, make, body, check, scoped = true, paged = true }: Options<D, R>) {
  const router = useRouter();
  const element = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<D>(() => make(record));
  const [from, setFrom] = useState(record);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { company } = useCompany();
  const companyId = record?.companyId ?? company?.id;
  const payload = () => (scoped ? { companyId, ...body(draft) } : body(draft));

  // Newer server data replaces the draft, but never something the user is typing.
  if (record !== from && !dirty) {
    setFrom(record);
    setDraft(make(record));
  }
  useUnsaved(dirty);

  const set = useCallback((patch: Partial<D> | ((draft: D) => Partial<D>)) => {
    setDraft((d) => ({ ...d, ...(typeof patch === "function" ? patch(d) : patch) }));
    setDirty(true);
  }, []);

  /** Same as set, for values the page fills in by itself. */
  const fill = useCallback((patch: Partial<D> | ((draft: D) => Partial<D>)) => {
    setDraft((d) => ({ ...d, ...(typeof patch === "function" ? patch(d) : patch) }));
  }, []);

  const run = async (key: string, job: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    setError(null);
    try {
      await job();
    } catch (reason) {
      setError((reason as Error).message);
    }
    setBusy(null);
  };

  const valid = () => {
    if (element.current && !complete(element.current)) return false;
    const wrong = scoped && !companyId ? "The company data has not finished loading. Wait a moment, then save again." : check?.(draft);
    if (wrong) setError(wrong);
    return !wrong;
  };

  const save = () => {
    if (busy || !valid()) return;
    void run("save", async () => {
      if (record) {
        await send(`${api}/${record.id}`, "PUT", payload());
        setDirty(false);
        toast.success(`${noun} saved`);
        return;
      }
      const created = await send<{ id: string }>(api, "POST", payload());
      setDirty(false);
      toast.success(`${noun} saved`);
      if (paged) {
        warm(`${api}/${created.id}`);
        router.replace(`${list}/${created.id}`);
      } else {
        router.push(list);
      }
      await new Promise(() => {});
    });
  };

  /** Saves the draft together with extra fields, such as a new status. */
  const act = (extra: Record<string, unknown>, done: string) => {
    if (busy || !record || !valid()) return;
    void run("act", async () => {
      await send(`${api}/${record.id}`, "PUT", { ...payload(), ...extra });
      setDirty(false);
      toast.success(done);
    });
  };

  /** Saves pending edits, then asks the server to do a step it carries out itself. */
  const step = <T,>(url: string, data: unknown, done: string | ((answer: T) => string)) => {
    if (busy || !record || (dirty && !valid())) return;
    void run("act", async () => {
      if (dirty) {
        await send(`${api}/${record.id}`, "PUT", payload());
        setDirty(false);
      }
      const answer = await send<T>(url, "POST", data);
      toast.success(typeof done === "string" ? done : done(answer));
    });
  };

  const reset = () => {
    setDraft(make(record));
    setDirty(false);
    setError(null);
  };

  const bind = <K extends KeysOf<D, string>>(key: K) => ({
    name: key,
    value: draft[key] as string,
    onChange: (e: TextEvent) => set({ [key]: e.target.value } as unknown as Partial<D>),
  });
  const pick = <K extends KeysOf<D, string>>(key: K) => ({
    value: draft[key] as string,
    onChange: (value: string) => set({ [key]: value } as unknown as Partial<D>),
  });
  const num = <K extends KeysOf<D, number>>(key: K) => ({
    name: key,
    value: draft[key] as number,
    onValue: (value: number) => set({ [key]: value } as unknown as Partial<D>),
  });
  const flag = <K extends KeysOf<D, boolean>>(key: K) => ({
    name: key,
    checked: draft[key] as boolean,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ [key]: e.target.checked } as unknown as Partial<D>),
  });

  return { id: record?.id, list, isNew: !record, element, draft, dirty, busy, error, setError, set, fill, run, save, act, step, reset, bind, pick, num, flag };
}

export type RecordFormState = Pick<ReturnType<typeof useRecordForm>, "id" | "list" | "isNew" | "element" | "dirty" | "busy" | "error" | "setError" | "save" | "reset">;

const nothing = () => {};

/** Form state of a page that only shows a record. */
export const reading = (id: string, list: string): RecordFormState => ({ id, list, isNew: false, element: { current: null }, dirty: false, busy: null, error: null, setError: nothing, save: nothing, reset: nothing });
