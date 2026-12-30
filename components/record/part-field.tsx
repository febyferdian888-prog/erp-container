"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useCanEdit } from "@/components/permissions";
import { Picker, type Choice } from "@/components/ui/picker";
import { matchPart, normPart, type PartCandidate } from "@/lib/part-match";
import { useChoices } from "@/lib/records";

export interface Part {
  id: string;
  sku: string;
  name: string;
  unit?: { code: string } | null;
  brand?: string | null;
  /** Other numbers the same part is sold under. */
  interchange?: string | null;
  standardPrice?: string | number;
}

interface Book {
  choices: Choice[];
  parts: Map<string, Part>;
  candidates: PartCandidate[];
}

// Every line of a document shares one book, built once per product list.
const books = new WeakMap<Part[], Book>();

export function bookOf(products: Part[]) {
  let book = books.get(products);
  if (!book) {
    book = {
      choices: products.map((p) => ({ value: p.sku, label: p.sku, note: [p.name, p.brand, p.interchange].filter(Boolean).join(", ") })),
      parts: new Map(products.map((p) => [normPart(p.sku), p])),
      candidates: products.map((p) => ({ partNumber: p.sku, source: "master", label: p.name })),
    };
    books.set(products, book);
  }
  return book;
}

interface Props {
  value: string;
  /** `before` is the product the old number pointed at. */
  onChange: (sku: string, part?: Part, before?: Part) => void;
  "aria-label"?: string;
}

/** Part number box: suggests registered products and points out numbers that are not registered. */
export function PartField({ value, onChange, "aria-label": name }: Props) {
  const products = useChoices<Part>("/api/products");
  const mayRegister = useCanEdit(["warehouse", "purchasing", "operational"]);
  const book = products.data ? bookOf(products.data) : undefined;
  const part = value.trim();
  const missing = !!book && !!part && !book.parts.has(normPart(part));
  const similar = useMemo(() => {
    if (!missing || !book) return [];
    const match = matchPart(part, book.candidates);
    return match.canonical ? [match.canonical] : match.suggestions.map((s) => s.partNumber);
  }, [missing, book, part]);

  const pick = (sku: string) => onChange(sku, book?.parts.get(normPart(sku)), book?.parts.get(normPart(part)));

  return (
    <div className="part">
      <Picker free value={value} onChange={pick} choices={book?.choices} error={products.error} onRetry={products.reload} placeholder="Search part" aria-label={name} />
      {missing && (
        <p className="part-hint">
          Not registered.{" "}
          {similar.length > 0 && <>Similar: {similar.map((sku) => <button key={sku} type="button" onClick={() => pick(sku)}>{sku}</button>)}</>}
          {mayRegister && <Link href={`/operational/products/new?sku=${encodeURIComponent(part)}`} target="_blank">Register</Link>}
        </p>
      )}
    </div>
  );
}
