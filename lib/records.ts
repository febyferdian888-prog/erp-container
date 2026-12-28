"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { signInAgain } from "@/lib/sign-in";
import { toast } from "@/lib/toast";

interface Entry {
  data?: unknown;
  error?: string;
  at: number;
  busy: boolean;
}

const FRESH_MS = 3000;
const WAITING: Entry = { at: 0, busy: true };
const IDLE: Entry = { at: 0, busy: false };

const entries = new Map<string, Entry>();
const watchers = new Map<string, Set<() => void>>();
const latest = new Map<string, number>();
/** Pick lists: saving a document does not change them, so they are not fetched again while on screen. */
const steady = new Set<string>();

function put(url: string, entry: Entry) {
  entries.set(url, entry);
  watchers.get(url)?.forEach((notify) => notify());
}

export class RequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Answers written for developers; for the user the status code says enough. */
const INTERNAL = /^Internal server error$|not found|^No (company )?access|does not belong|(is|are) required$|^Invalid /i;

function explain(status: number, said: string | undefined) {
  if (said && !INTERNAL.test(said)) return said;
  if (status === 400) return "Some fields are incomplete or do not match. Check them, then try again.";
  if (status === 403) return "Your role has no access to this data. Contact an admin if you need it.";
  if (status === 404) return "This data was not found. It may have been deleted.";
  return `The server could not process the request (code ${status}). Try again; if nothing changes, tell your admin.`;
}

/** JSON request that fails with a sentence the user can act on. */
export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new RequestError("The server cannot be reached. Check your internet connection, then try again.", 0);
  }
  if (res.status === 401) {
    signInAgain();
    throw new RequestError("Your session has ended. Sign in again to continue.", 401);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new RequestError(explain(res.status, body?.error), res.status);
  return body as T;
}

/** Sends a change and resolves once the data on screen shows the new state. */
export async function send<T = unknown>(url: string, method: "POST" | "PUT" | "PATCH" | "DELETE", body?: unknown): Promise<T> {
  const result = await request<T>(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  await refreshRecords();
  return result;
}

/** A change made from a list: says in a toast how it went, and returns whether it worked. */
export async function change(url: string, method: "POST" | "PUT" | "PATCH" | "DELETE", body: unknown, done: string) {
  try {
    await send(url, method, body);
    toast.success(done);
    return true;
  } catch (reason) {
    toast.error((reason as Error).message);
    return false;
  }
}

async function load(url: string, force = false) {
  const now = entries.get(url);
  if (now?.busy && now.at === 0 && now !== WAITING && !force) return;
  if (!force && now && now.data !== undefined && Date.now() - now.at < FRESH_MS) return;
  const turn = (latest.get(url) ?? 0) + 1;
  latest.set(url, turn);
  put(url, { data: now?.data, at: 0, busy: true });
  let next: Entry;
  try {
    next = { data: await request<unknown>(url), at: Date.now(), busy: false };
  } catch (error) {
    next = { data: now?.data, error: (error as Error).message, at: 0, busy: false };
  }
  // A slower, older answer must not replace a newer one.
  if (latest.get(url) === turn) put(url, next);
}

/** Fetches ahead of a click, so the page being opened already has its data. */
export const warm = (url: string) => { void load(url); };

/** Drops cached responses; the ones on screen are fetched again. */
export async function refreshRecords() {
  const jobs: Promise<void>[] = [];
  for (const [url, entry] of [...entries]) {
    if (!watchers.get(url)?.size) entries.delete(url);
    else if (steady.has(url)) entries.set(url, { ...entry, at: 0 });
    else jobs.push(load(url, true));
  }
  await Promise.all(jobs);
}

/** Reads the pick lists on screen again, after something was added to them in another tab. */
export async function renewChoices() {
  await Promise.all([...steady].filter((url) => watchers.get(url)?.size).map((url) => load(url, true)));
}

/** For a page that is about to close: everything is read again on the next visit. */
export function expireRecords() {
  for (const [url, entry] of [...entries]) {
    if (watchers.get(url)?.size) entries.set(url, { ...entry, at: 0 });
    else entries.delete(url);
  }
}

export function saved(message: string) {
  void refreshRecords();
  toast.success(message);
}

/** Reads a GET endpoint: shows what is already in memory, then checks for newer data. */
export function useRecords<T>(url: string | null) {
  const subscribe = useCallback((notify: () => void) => {
    if (!url) return () => {};
    const set = watchers.get(url) ?? new Set();
    watchers.set(url, set.add(notify));
    return () => { set.delete(notify); };
  }, [url]);

  const entry = useSyncExternalStore(
    subscribe,
    () => (url ? entries.get(url) ?? WAITING : IDLE),
    () => (url ? WAITING : IDLE),
  );

  useEffect(() => { if (url) void load(url); }, [url]);

  const reload = useCallback(() => { if (url) void load(url, true); }, [url]);

  return {
    data: entry.data as T | undefined,
    error: entry.error,
    loading: entry.busy && entry.data === undefined,
    refreshing: entry.busy && entry.data !== undefined,
    reload,
  };
}

/** The last answer that arrived, so a page keeps its numbers while the ones for another filter load. */
export function useLast<T>(data: T | undefined) {
  const [last, setLast] = useState(data);
  if (data !== undefined && data !== last) setLast(data);
  return data ?? last;
}

/** Choices for a picker: customers, products, units, and the like. */
export function useChoices<T>(url: string | null) {
  if (url) steady.add(url);
  return useRecords<T[]>(url);
}

export interface Company {
  id: string;
  name: string;
}

/** The company new documents belong to: the first one the user is a member of. */
export function useCompany() {
  const { data, error, loading, reload } = useChoices<Company>("/api/companies");
  return { data, company: data?.[0] ?? null, companies: data ?? [], error, loading, reload };
}
