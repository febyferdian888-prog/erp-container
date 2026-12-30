import type { Prisma, PrismaClient } from "@prisma/client";
import { thisYear } from "@/lib/due";

type Db = PrismaClient | Prisma.TransactionClient;
type Highest = (db: Db, companyId: string, startsWith: string) => Promise<string | undefined>;

// Numbers are zero-padded, so the last one in text order is also the highest.
const HIGHEST = {
  SO: async (db, companyId, startsWith) => (await db.salesOrder.findFirst({ where: { companyId, soNumber: { startsWith } }, orderBy: { soNumber: "desc" }, select: { soNumber: true } }))?.soNumber,
  PO: async (db, companyId, startsWith) => (await db.purchaseOrder.findFirst({ where: { companyId, poNumber: { startsWith } }, orderBy: { poNumber: "desc" }, select: { poNumber: true } }))?.poNumber,
  PR: async (db, companyId, startsWith) => (await db.purchaseRequest.findFirst({ where: { companyId, requestNumber: { startsWith } }, orderBy: { requestNumber: "desc" }, select: { requestNumber: true } }))?.requestNumber,
  PH: async (db, companyId, startsWith) => (await db.priceInquiry.findFirst({ where: { companyId, number: { startsWith } }, orderBy: { number: "desc" }, select: { number: true } }))?.number,
  GR: async (db, companyId, startsWith) => (await db.goodsReceipt.findFirst({ where: { companyId, receiptNumber: { startsWith } }, orderBy: { receiptNumber: "desc" }, select: { receiptNumber: true } }))?.receiptNumber,
  CLM: async (db, companyId, startsWith) => (await db.supplierClaim.findFirst({ where: { companyId, claimNumber: { startsWith } }, orderBy: { claimNumber: "desc" }, select: { claimNumber: true } }))?.claimNumber,
  BILL: async (db, companyId, startsWith) => (await db.bill.findFirst({ where: { companyId, billNumber: { startsWith } }, orderBy: { billNumber: "desc" }, select: { billNumber: true } }))?.billNumber,
  KW: async (db, companyId, startsWith) => (await db.payment.findFirst({ where: { companyId, paymentNumber: { startsWith } }, orderBy: { paymentNumber: "desc" }, select: { paymentNumber: true } }))?.paymentNumber,
  BP: async (db, companyId, startsWith) => (await db.payment.findFirst({ where: { companyId, paymentNumber: { startsWith } }, orderBy: { paymentNumber: "desc" }, select: { paymentNumber: true } }))?.paymentNumber,
  JE: async (db, companyId, startsWith) => (await db.journalEntry.findFirst({ where: { companyId, entryNumber: { startsWith } }, orderBy: { entryNumber: "desc" }, select: { entryNumber: true } }))?.entryNumber,
  RFQ: async (db, companyId, startsWith) => (await db.rFQ.findFirst({ where: { companyId, number: { startsWith } }, orderBy: { number: "desc" }, select: { number: true } }))?.number,
  PRJ: async (db, companyId, startsWith) => (await db.project.findFirst({ where: { companyId, projectNumber: { startsWith } }, orderBy: { projectNumber: "desc" }, select: { projectNumber: true } }))?.projectNumber,
  SPK: async (db, companyId, startsWith) => (await db.workOrder.findFirst({ where: { companyId, orderNumber: { startsWith } }, orderBy: { orderNumber: "desc" }, select: { orderNumber: true } }))?.orderNumber,
  EMP: async (db, companyId, startsWith) => (await db.employee.findFirst({ where: { companyId, employeeNumber: { startsWith } }, orderBy: { employeeNumber: "desc" }, select: { employeeNumber: true } }))?.employeeNumber,
  REIMB: async (db, companyId, startsWith) => (await db.reimbursement.findFirst({ where: { employee: { companyId }, reimbursementNumber: { startsWith } }, orderBy: { reimbursementNumber: "desc" }, select: { reimbursementNumber: true } }))?.reimbursementNumber,
} satisfies Record<string, Highest>;

/**
 * "KW-2026-0040": one above the highest number in use that year, so deleting a document never makes a number come back.
 * `after` keeps a series going past documents that carry the company's paper numbers.
 */
export async function nextNumber(db: Db, kind: keyof typeof HIGHEST, companyId: string, { year = thisYear(), after = 0 } = {}) {
  const series = `${kind}-${year}-`;
  const used = parseInt((await HIGHEST[kind](db, companyId, series))?.slice(series.length) ?? "", 10) || 0;
  return series + String(Math.max(used, after) + 1).padStart(4, "0");
}

/** The database refused a document number because the company already uses it, as opposed to any other unique column. */
export function isNumberTaken(error: unknown) {
  const { code, meta } = (error ?? {}) as { code?: string; meta?: { target?: unknown } };
  const columns = Array.isArray(meta?.target) ? meta.target.map(String) : [];
  return code === "P2002" && columns.includes("companyId") && columns.some((c) => /number$/i.test(c));
}

/**
 * Two people saving at the same moment pick the same next number; the later save runs again and takes the one after.
 * `save` reads the number itself, before any check another save can change, so a second try checks again too.
 */
export async function withNextNumber<T>(save: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await save();
    } catch (error) {
      if (!isNumberTaken(error) || tries === 8) throw error;
    }
  }
}

// PT MDA's own numbering, used on paper long before this app existed — kept so
// invoices, quotations, and surat jalan generated here read exactly like the
// ones the company has always issued (Tahap 9 audit: system-generated numbers
// like "INV-2026-0048" didn't match the format staff and customers expect).
const ROMAN_MONTHS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

function romanMonth(date: Date): string {
  return ROMAN_MONTHS[date.getMonth()];
}

function pad3(n: number): string {
  return String(n).padStart(3, "0");
}

export function formatMdaInvoiceNumber(seq: number, date: Date): string {
  return `${pad3(seq)}/MDA-INV/${romanMonth(date)}/${date.getFullYear()}`;
}

export function formatMdaDeliveryNumber(seq: number, date: Date): string {
  return `${pad3(seq)}/SJ-MDA/${romanMonth(date)}/${date.getFullYear()}`;
}

export function formatMdaHandoverNumber(seq: number, date: Date): string {
  return `${pad3(seq)}/MDA-HO/BASTP/${romanMonth(date)}/${date.getFullYear()}`;
}

export function formatMdaQuotationNumber(seq: number, date: Date): string {
  return `${String(seq).padStart(4, "0")}/MDA/${romanMonth(date)}-${date.getFullYear()}`;
}

const MDA_INVOICE_RE = /^(\d+)\/MDA-INV\/[IVXLC]+\/\d{4}$/i;
const MDA_DELIVERY_RE = /^(\d+)\/SJ-MDA\/[IVXLC]+\/\d{4}$/i;
const MDA_HANDOVER_RE = /^(\d+)\/MDA-HO\/BASTP\/[IVXLC]+\/\d{4}$/i;
const MDA_QUOTATION_RE = /^(\d+)\/MDA\/[IVXLC]+-\d{4}$/i;

/**
 * Last number PT MDA had issued outside this app when it took the series over (30 December 2026):
 * delivery order 089 and quotation 0138 exist only as Excel files, so counting the rows here would hand
 * out 077 and 0120 a second time.
 */
const LAST_ON_PAPER = { invoice: 64, delivery: 89, quotation: 138 };

/**
 * One above the highest number ever issued. The company never starts over in January: invoice
 * 023/MDA-INV/XII/2025 was followed by 024/MDA-INV/I/2026, and only the month and year change.
 * Numbers in another shape (SJ-2026-0059, QT-2026-9131) stay on their documents but do not count.
 * A company without documents in the series starts at 1.
 */
function nextInSeries(numbers: string[], shape: RegExp, lastOnPaper: number): number {
  const used = numbers.map((n) => Number(n.match(shape)?.[1] ?? 0));
  const highest = Math.max(0, ...used);
  return (highest && Math.max(highest, lastOnPaper)) + 1;
}

export function nextInvoiceSequence(existingNumbers: string[]): number {
  return nextInSeries(existingNumbers, MDA_INVOICE_RE, LAST_ON_PAPER.invoice);
}

export function nextDeliverySequence(existingNumbers: string[]): number {
  return nextInSeries(existingNumbers, MDA_DELIVERY_RE, LAST_ON_PAPER.delivery);
}

export function nextQuotationSequence(existingNumbers: string[]): number {
  return nextInSeries(existingNumbers, MDA_QUOTATION_RE, LAST_ON_PAPER.quotation);
}

/**
 * BASTP 011 (Waskita, November 2025) was the last of its own series on paper; later ones borrowed the number of an
 * invoice or a delivery order. None of them is in this app, so the company's own invoices tell that the paper series applies.
 */
export async function nextHandoverNumber(db: Db, companyId: string, date: Date) {
  const [rows, ours] = await Promise.all([
    db.workHandover.findMany({ where: { companyId }, select: { number: true } }),
    db.invoice.findFirst({ where: { companyId, invoiceNumber: { contains: "/MDA-INV/" } }, select: { id: true } }),
  ]);
  const highest = Math.max(ours ? 11 : 0, ...rows.map((r) => Number(r.number.match(MDA_HANDOVER_RE)?.[1] ?? 0)));
  return formatMdaHandoverNumber(highest + 1, date);
}

/** A kwitansi carries the number of its invoice: 062/MDA-INV/XII/2026 gives 062/MDA-HO/Kwitansi/XII/2026. */
export function kwitansiNumberFor(invoiceNumber: string) {
  return /MDA-INV/i.test(invoiceNumber) ? invoiceNumber.replace(/MDA-INV/i, "MDA-HO/Kwitansi") : `KWT-${invoiceNumber}`;
}

/**
 * Number for a payment received. One payment that settles the invoice takes the invoice's kwitansi number.
 * Instalments add their order, 062-1/MDA-HO/Kwitansi/XII/2026 then 062-2/..., so two amounts never share a number.
 * Money that belongs to no invoice keeps the KW-2026-0040 series.
 */
export async function nextReceiptNumber(db: Db, companyId: string, invoice: { id: string; invoiceNumber: string } | null, settles: boolean) {
  if (!invoice) return nextNumber(db, "KW", companyId);
  const whole = kwitansiNumberFor(invoice.invoiceNumber);
  const [, first, rest] = whole.match(/^([^/]+)(.*)$/)!;
  const [earlier, taken] = await Promise.all([
    db.paymentAllocation.count({ where: { invoiceId: invoice.id } }),
    db.payment.findMany({ where: { companyId, paymentNumber: { startsWith: first, endsWith: rest } }, select: { paymentNumber: true } }),
  ]);
  const numbers = taken.map((p) => p.paymentNumber);
  if (settles && !earlier && !numbers.length) return whole;
  const highest = Math.max(0, ...numbers.map((n) => (n === whole ? 1 : Number(n.slice(first.length, n.length - rest.length).match(/^-(\d+)$/)?.[1] ?? 0))));
  return `${first}-${Math.max(earlier, highest) + 1}${rest}`;
}
