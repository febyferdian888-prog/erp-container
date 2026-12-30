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

export function formatMdaQuotationNumber(seq: number, date: Date): string {
  return `${pad3(seq)}/MDA/${romanMonth(date)}-${date.getFullYear()}`;
}

const MDA_INVOICE_RE = /^(\d+)\/MDA-INV\/[IVXLC]+\/(\d{4})$/i;
const INVOICE_SYSTEM_RE = /^INV-(\d{4})-(\d+)$/;
const MDA_DELIVERY_RE = /^(\d+)\/SJ-MDA\/[IVXLC]+\/(\d{4})$/i;
const DELIVERY_SYSTEM_RE = /^SJ-(\d{4})-(\d+)$/;
const MDA_QUOTATION_RE = /^(\d+)\/MDA\/[IVXLC]+-(\d{4})$/i;

/**
 * Highest sequence number already used for `year` in the MDA paper format,
 * plus (for Invoice/Delivery only) this app's old "PREFIX-YYYY-NNNN" format —
 * that old format really did count up one-per-document, so folding it in
 * avoids picking a lower number than documents already created this way. Not
 * applied to Quotation: its old "QT-YYYY-NNNN" suffix was a random
 * Date.now() tail, not a count, so treating it as a sequence would produce
 * absurd numbers (Tahap 9 audit — none of the existing numbers are
 * renumbered, this only affects what gets generated going forward).
 */
function maxSequenceForYear(numbers: string[], year: number, legacyRe: RegExp, systemRe: RegExp | null): number {
  let max = 0;
  for (const n of numbers) {
    const legacy = n.match(legacyRe);
    if (legacy && Number(legacy[2]) === year) {
      max = Math.max(max, parseInt(legacy[1], 10));
      continue;
    }
    const system = systemRe ? n.match(systemRe) : null;
    if (system && Number(system[1]) === year) {
      max = Math.max(max, parseInt(system[2], 10));
    }
  }
  return max;
}

export function nextInvoiceSequence(existingNumbers: string[], date: Date): number {
  return maxSequenceForYear(existingNumbers, date.getFullYear(), MDA_INVOICE_RE, INVOICE_SYSTEM_RE) + 1;
}

export function nextDeliverySequence(existingNumbers: string[], date: Date): number {
  return maxSequenceForYear(existingNumbers, date.getFullYear(), MDA_DELIVERY_RE, DELIVERY_SYSTEM_RE) + 1;
}

export function nextQuotationSequence(existingNumbers: string[], date: Date): number {
  return maxSequenceForYear(existingNumbers, date.getFullYear(), MDA_QUOTATION_RE, null) + 1;
}
