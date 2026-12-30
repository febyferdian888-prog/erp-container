/**
 * How a Sales Order is billed. No server imports, so forms and routes work out the same
 * figures. Amounts are before PPN; each invoice adds PPN on its own part.
 */
export type Billing = "delivery" | "cbd" | "staged";
export type InvoiceKind = "full" | "dp" | "term" | "final";

export const BILLING: Record<Billing, { label: string; note: string }> = {
  delivery: { label: "After delivery", note: "One invoice once the customer has signed for all goods, or signed the BASTP for services." },
  cbd: { label: "Cash before delivery", note: "The invoice comes first. Goods leave after it is paid in full." },
  staged: { label: "Down payment and progress", note: "Several invoices. The final one follows once the customer has signed for all goods, or signed the BASTP for services." },
};
export const isBilling = (v: unknown): v is Billing => typeof v === "string" && v in BILLING;

export const INVOICE_KIND: Record<InvoiceKind, string> = { full: "Full invoice", dp: "Down payment", term: "Progress invoice", final: "Final invoice" };

/** An order that is invoiced, at least in part, before its goods leave. */
export const isAdvance = (billing: string) => billing !== "delivery";

const CENT = 0.5;
type Numeric = number | string | { toString(): string };
const round = (n: number) => Math.round(n * 100) / 100;

export interface BilledInvoice {
  id: string;
  invoiceNumber: string;
  kind: string;
  status: string;
  totalAmount: Numeric;
}
export interface BilledOrder {
  billing: string;
  dpPercent: Numeric | null;
  poNumber: string;
  items: { partNumber: string | null; description: string; quantity: Numeric; unit: string | null; unitPrice: Numeric; subtotal: Numeric }[];
}

export const orderValue = (items: { subtotal: Numeric }[]) => round(items.reduce((sum, i) => sum + Number(i.subtotal), 0));
const live = <T extends { status: string }>(invoices: T[]) => invoices.filter((i) => i.status !== "cancelled");

/** What has been invoiced of an order, and what is left. A full or final invoice always closes it. */
export function billedOf(billing: string, items: { subtotal: Numeric }[], invoices: Omit<BilledInvoice, "invoiceNumber">[]) {
  const all = live(invoices);
  const total = orderValue(items);
  const billed = round(all.reduce((sum, i) => sum + Number(i.totalAmount), 0));
  const closed = billing === "staged" ? all.some((i) => i.kind === "final" || i.kind === "full") : all.length > 0;
  return { total, billed, left: closed ? 0 : Math.max(0, round(total - billed)), closed };
}

/** The invoice that comes next on an order billed in stages. */
export function nextKind(order: { dpPercent: Numeric | null }, invoices: { kind: string; status: string }[], signed: boolean): InvoiceKind {
  const dp = Number(order.dpPercent ?? 0) > 0 && !live(invoices).some((i) => i.kind === "dp");
  return dp ? "dp" : signed ? "final" : "term";
}

const percent = (part: number, whole: number) => (whole > 0 ? String(round((part / whole) * 100)).replace(".", ",") : "0");
export const dpAmount = (order: { dpPercent: Numeric | null; items: { subtotal: Numeric }[] }) => Math.round((orderValue(order.items) * Number(order.dpPercent ?? 0)) / 100);

export interface StagedLine {
  partNumber: string;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  subtotal: number;
}

/** Lines of one staged invoice: a share of the order, or the whole order less what was invoiced before. */
export function stagedLines(kind: InvoiceKind, amount: number, order: BilledOrder, before: BilledInvoice[]): StagedLine[] {
  const total = orderValue(order.items);
  const earlier = live(before);
  if (kind === "final") {
    return [
      ...order.items.map((i) => ({ partNumber: i.partNumber ?? "", description: i.description, quantity: Number(i.quantity), unit: i.unit || "pcs", unitPrice: Number(i.unitPrice), subtotal: Number(i.subtotal) })),
      ...earlier.map((i) => ({ partNumber: "", description: `Less ${i.kind === "dp" ? "down payment" : "progress payment"}, invoice ${i.invoiceNumber}`, quantity: 1, unit: "ls", unitPrice: -Number(i.totalAmount), subtotal: -Number(i.totalAmount) })),
    ];
  }
  const label = kind === "dp" ? "Down payment" : `Progress payment ${earlier.filter((i) => i.kind === "term").length + 1}`;
  return [{ partNumber: "", description: `${label} ${percent(amount, total)}% for order ${order.poNumber}`, quantity: 1, unit: "ls", unitPrice: amount, subtotal: amount }];
}

/** Why this invoice cannot be made yet, in a sentence, or nothing. `others` leaves out the invoice itself. */
export function billingTrouble(order: BilledOrder, kind: InvoiceKind, amount: number, others: BilledInvoice[]): string | undefined {
  const before = live(others);
  if (order.billing !== "staged") {
    if (kind !== "full") return "This Sales Order is billed with one invoice. Change its billing to down payment and progress first.";
    return before.length ? `This Sales Order already has invoice ${before[0].invoiceNumber}. Cancel or delete it first if you want to create it again.` : undefined;
  }
  if (kind === "full") return "This Sales Order is billed in stages. Choose down payment, progress, or final invoice.";
  const last = before.find((i) => i.kind === "final" || i.kind === "full");
  if (last) return `This Sales Order is already closed by invoice ${last.invoiceNumber}.`;
  const { left } = billedOf(order.billing, order.items, before);
  if (kind === "final") {
    const draft = before.find((i) => i.status === "draft");
    if (draft) return `Invoice ${draft.invoiceNumber} is still a draft. Mark it as sent or delete it before the final invoice.`;
    return left <= CENT ? "Nothing is left to invoice on this Sales Order." : undefined;
  }
  if (kind === "dp") {
    const dp = before.find((i) => i.kind === "dp");
    if (dp) return `This Sales Order already has down payment invoice ${dp.invoiceNumber}.`;
    if (!(Number(order.dpPercent ?? 0) > 0)) return "This Sales Order has no down payment. Enter the percentage on the order first.";
  }
  if (!(amount > 0)) return "Enter the amount to invoice.";
  if (amount >= left - CENT) return "This amount would bill everything that is left. The last part is the final invoice, made after the customer has signed for all goods.";
}

/** Reads the billing out of the terms on a quotation, when they are clear about it. */
export function billingFrom(terms: string | null | undefined): { billing: Billing; dpPercent: number } | null {
  const t = (terms || "").trim();
  if (/\bcbd\b|cash before delivery/i.test(t)) return { billing: "cbd", dpPercent: 0 };
  const dp = t.match(/(?:\bdp\b|down payment)\D{0,3}(\d{1,2}(?:[.,]\d+)?)\s*%/i);
  return dp ? { billing: "staged", dpPercent: Number(dp[1].replace(",", ".")) } : null;
}

/** The down payment sent with an order: only staged orders have one, and it is never the whole order. */
export function dpOf(sent: { billing?: unknown; dpPercent?: unknown }) {
  const share = round(Number(sent.dpPercent) || 0);
  return sent.billing === "staged" && share > 0 ? Math.min(share, 99) : null;
}
