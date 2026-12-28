// Coretax numbers have 17 digits (PER-11/PJ/2025, article 37); the older 010.000-24.12345678 layout has 16.
export const digitsOnly = (s: unknown) => String(s ?? "").replace(/\D/g, "");

export function parseTaxInvoiceNumber(input: unknown): { ok: true; value: string } | { ok: false; error: string } {
  const d = digitsOnly(input);
  if (d.length !== 17 && d.length !== 16) return { ok: false, error: `The tax invoice number must have 17 digits, or 16 digits in the old format. You entered ${d.length}.` };
  return { ok: true, value: d };
}

export const formatTaxInvoiceNumber = (n: string | null | undefined) =>
  n && n.length === 16 ? `${n.slice(0, 3)}.${n.slice(3, 6)}-${n.slice(6, 8)}.${n.slice(8)}` : n ?? "";
