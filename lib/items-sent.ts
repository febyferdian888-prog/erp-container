import { NextResponse } from "next/server";

/** These documents rewrite their goods on every save, so a request without the list would erase them. */
export function itemsMissing(body: { items?: unknown }) {
  if (Array.isArray(body.items)) return null;
  return NextResponse.json({ error: "The item list was not sent, so the change was not saved. Reload this page." }, { status: 400 });
}
