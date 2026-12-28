import { prisma } from "@/lib/db";
import { normName } from "@/lib/name-utils";
import { matchPart, type PartCandidate, type PartMatch } from "@/lib/part-match";

export interface ImportRow {
  row: number;
  date: string | null;
  dateRaw: string;
  vendor: string;
  invoiceNo: string;
  partNumber: string;
  description: string;
  qty: number | null;
  unit: string;
  unitPrice: number | null;
  amount: number | null;
  ppn: number | null;
  pph: number | null;
  dueDate: string | null;
  soNumber?: string;
  soRef: string;
  paidDate: string | null;
  paidAmount: number | null;
  notes: string;
}

export interface ImportOptions {
  defaultPpn: number;
  pricesIncludePpn: boolean;
  defaultDueDays: number;
  applyPartSync?: boolean;
}

export interface PreviewItem {
  row: number;
  partNumber: string;
  description: string;
  qty: number;
  unit: string;
  unitPrice: number;
  subtotal: number;
  soRef: string;
  soId: string | null;
  soNumber: string | null;
  extraSoNumbers: string[];
  originalPartNumber: string | null;
  partMatch: PartMatch;
  notes: string;
}

export interface PreviewBill {
  key: string;
  vendorName: string;
  invoiceNo: string;
  date: string | null;
  dueDate: string | null;
  ppn: number;
  total: number;
  tax: number;
  grand: number;
  pph: number;
  paidDate: string | null;
  paidAmount: number;
  notes: string;
  items: PreviewItem[];
  errors: string[];
  warnings: string[];
  status: "ok" | "error" | "duplicate";
}

export interface VendorMatch {
  name: string;
  rows: number;
  supplierId: string | null;
  suggestions: { id: string; name: string }[];
}

function similarity(a: string, b: string) {
  const ta = new Set(a.split(" ").filter(Boolean));
  const tb = new Set(b.split(" ").filter(Boolean));
  if (!ta.size || !tb.size) return 0;
  let common = 0;
  ta.forEach((t) => tb.has(t) && common++);
  return common / Math.max(ta.size, tb.size);
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const addDays = (iso: string, n: number) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export async function analyzePurchaseImport(companyId: string, rows: ImportRow[], opt: ImportOptions) {
  const [suppliers, salesOrders, existingBills, products] = await Promise.all([
    prisma.supplier.findMany({ where: { companyId, deletedAt: null }, select: { id: true, name: true } }),
    prisma.salesOrder.findMany({
      where: { companyId, deletedAt: null },
      select: { id: true, soNumber: true, poNumber: true, items: { select: { partNumber: true, description: true } } },
    }),
    prisma.bill.findMany({
      where: { companyId, deletedAt: null },
      select: { supplierId: true, vendorInvoiceNumber: true, billNumber: true, billDate: true, totalAmount: true },
    }),
    prisma.product.findMany({ where: { companyId, deletedAt: null }, select: { sku: true, name: true } }),
  ]);
  const applyPartSync = opt.applyPartSync !== false;
  const masterCandidates: PartCandidate[] = products.map((p) => ({ partNumber: p.sku, source: "master", label: p.name }));

  const supplierByNorm = new Map(suppliers.map((s) => [normName(s.name), s]));
  type SoRec = (typeof salesOrders)[number];
  const soByRef = new Map<string, SoRec>();
  for (const so of salesOrders) {
    soByRef.set(so.poNumber.trim().toLowerCase(), so);
    soByRef.set(so.soNumber.trim().toLowerCase(), so);
  }
  // Several SOs/POs can share one cell, separated by / , ; or line breaks.
  // SO numbers never contain a slash, but customer PO numbers do, so PO refs only split on " / ".
  const splitSoRefs = (v: string) => v.split(/\s*[/,;&\n]\s*/).map((x) => x.trim()).filter(Boolean);
  const splitPoRefs = (v: string) => v.split(/\s+\/\s+|\s*[,;&\n]\s*/).map((x) => x.trim()).filter(Boolean);

  // ---- vendors
  const vendorRows = new Map<string, { name: string; rows: number }>();
  for (const r of rows) {
    const name = r.vendor.trim();
    if (!name) continue;
    const key = normName(name);
    const v = vendorRows.get(key) ?? { name, rows: 0 };
    v.rows++;
    vendorRows.set(key, v);
  }
  const vendors: VendorMatch[] = [...vendorRows.entries()].map(([key, v]) => {
    const exact = supplierByNorm.get(key);
    const suggestions = exact
      ? []
      : suppliers
          .map((s) => ({ s, score: similarity(key, normName(s.name)) }))
          .filter((x) => x.score >= 0.5)
          .sort((a, b) => b.score - a.score)
          .slice(0, 3)
          .map((x) => ({ id: x.s.id, name: x.s.name }));
    return { name: v.name, rows: v.rows, supplierId: exact?.id ?? null, suggestions };
  });

  // ---- group rows into bills
  const groups = new Map<string, ImportRow[]>();
  for (const r of rows) {
    const inv = r.invoiceNo.trim().toLowerCase();
    const key = `${normName(r.vendor)}|${inv || `noinv:${r.date ?? "?"}`}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  }

  const existingKey = new Set(
    existingBills
      .filter((b) => b.vendorInvoiceNumber)
      .map((b) => `${b.supplierId}|${b.vendorInvoiceNumber!.trim().toLowerCase()}`)
  );

  const bills: PreviewBill[] = [];
  for (const [key, grows] of groups) {
    const first = grows[0];
    const errors: string[] = [];
    const warnings: string[] = [];
    const vendorName = first.vendor.trim();
    if (!vendorName) errors.push("Vendor missing");

    const date = grows.find((g) => g.date)?.date ?? null;
    if (!date) errors.push(first.dateRaw ? `Date could not be read: "${first.dateRaw}"` : "Date missing");

    const ppn = grows.find((g) => g.ppn !== null)?.ppn ?? opt.defaultPpn;
    const divisor = opt.pricesIncludePpn ? 1 + ppn / 100 : 1;

    const items: PreviewItem[] = [];
    for (const g of grows) {
      const rowErr: string[] = [];
      if (!g.description.trim() && !g.partNumber.trim()) rowErr.push("description/part number missing");
      if (g.qty === null || g.qty <= 0) rowErr.push("invalid quantity");
      let unitPrice = g.unitPrice;
      if (unitPrice === null && g.amount !== null && g.qty && g.qty > 0) unitPrice = g.amount / g.qty;
      if (unitPrice === null || unitPrice < 0) rowErr.push("price missing");
      if (rowErr.length) {
        errors.push(`Row ${g.row}: ${rowErr.join(", ")}`);
        continue;
      }
      const price = r2(unitPrice! / divisor);
      // "No. Sales Order" wins; the customer PO column is the fallback.
      const soNumberText = (g.soNumber || "").trim();
      const refText = soNumberText || g.soRef.trim();
      const refs = soNumberText ? splitSoRefs(soNumberText) : soByRef.has(refText.toLowerCase()) ? [refText] : splitPoRefs(refText);
      const foundSos: SoRec[] = [];
      for (const ref of refs) {
        const hit = soByRef.get(ref.toLowerCase()) ?? (refs.length === 1 ? soByRef.get(refText.toLowerCase()) : undefined);
        if (hit && !foundSos.includes(hit)) foundSos.push(hit);
        else if (!hit) warnings.push(`Row ${g.row}: reference "${ref}" matches no Sales Order`);
      }
      const so = foundSos[0];
      const extraSos = foundSos.slice(1).map((x) => x.soNumber);
      if (extraSos.length) {
        warnings.push(`Row ${g.row}: bought for ${foundSos.length} SOs (${foundSos.map((x) => x.soNumber).join(" / ")}); recorded on ${so.soNumber}, the others are written in the item note`);
      }

      const soCandidates: PartCandidate[] = foundSos.flatMap((x) =>
        x.items.filter((i) => (i.partNumber || "").trim()).map((i) => ({ partNumber: i.partNumber!, source: "so" as const, label: i.description }))
      );
      let partMatch = matchPart(g.partNumber, [...soCandidates, ...masterCandidates]);
      // Historical records only: a close-but-not-exact part is taken as the same part
      // (the nearest registered number wins). New sales entries stay strict.
      if (applyPartSync && partMatch.status === "suggest") {
        partMatch = { ...partMatch, status: "similar", canonical: partMatch.suggestions[0].partNumber, source: partMatch.suggestions[0].source };
      }
      const useCanonical = applyPartSync && partMatch.canonical && partMatch.canonical !== g.partNumber.trim();
      const finalPart = useCanonical ? partMatch.canonical! : g.partNumber.trim();
      if (useCanonical) warnings.push(`Row ${g.row}: part "${g.partNumber.trim()}" matched to "${finalPart}" (${partMatch.source === "so" ? "as on the invoice/SO" : "as in the product list"})`);
      items.push({
        row: g.row,
        partNumber: finalPart,
        originalPartNumber: useCanonical ? g.partNumber.trim() : null,
        partMatch,
        extraSoNumbers: extraSos,
        description: g.description.trim() || g.partNumber.trim(),
        qty: g.qty!,
        unit: g.unit.trim() || "pcs",
        unitPrice: price,
        subtotal: r2(g.qty! * price),
        soRef: g.soRef.trim(),
        soId: so?.id ?? null,
        soNumber: so?.soNumber ?? null,
        notes: [g.notes.trim(), extraSos.length ? `Also for SO: ${extraSos.join(" / ")}` : "", useCanonical ? `Original part in summary: ${g.partNumber.trim()}` : ""].filter(Boolean).join(" | "),
      });
    }

    const invoiceNo = first.invoiceNo.trim();
    if (!invoiceNo) warnings.push("No vendor invoice number: grouped by vendor and date");

    const total = r2(items.reduce((s, i) => s + i.subtotal, 0));
    const tax = r2((total * ppn) / 100);
    const dueDate = grows.find((g) => g.dueDate)?.dueDate ?? (date ? addDays(date, opt.defaultDueDays) : null);
    const paidDate = grows.find((g) => g.paidDate)?.paidDate ?? null;
    const paidRaw = grows.reduce((s, g) => s + (g.paidAmount ?? 0), 0);
    const grand = r2(total + tax);
    const pph = Math.min(r2(grows.reduce((t, g) => t + (g.pph ?? 0), 0)), grand);
    const paidAmount = paidRaw > 0 ? Math.min(paidRaw, grand) : paidDate ? grand : 0;

    let status: PreviewBill["status"] = errors.length ? "error" : "ok";
    const supplier = supplierByNorm.get(normName(vendorName));
    if (status === "ok" && supplier && invoiceNo && existingKey.has(`${supplier.id}|${invoiceNo.toLowerCase()}`)) {
      status = "duplicate";
      warnings.push("This vendor invoice was already entered and will be skipped");
    }
    if (status === "ok" && supplier && !invoiceNo && date) {
      const same = existingBills.find(
        (b) => b.supplierId === supplier.id && b.billDate.toISOString().slice(0, 10) === date && Math.abs(Number(b.totalAmount) - total) < 1
      );
      if (same) warnings.push(`Similar to ${same.billNumber} (same vendor, date, and value). Check it to avoid a duplicate`);
    }

    bills.push({
      key, vendorName, invoiceNo, date, dueDate, ppn, total, tax, grand, pph, paidDate, paidAmount,
      notes: [...new Set(grows.map((g) => g.notes.trim()).filter(Boolean))].join("; "),
      items, errors, warnings, status,
    });
  }

  bills.sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.vendorName.localeCompare(b.vendorName));

  const ok = bills.filter((b) => b.status === "ok");
  const linkedItems = bills.flatMap((b) => b.items).filter((i) => i.soId).length;
  return {
    vendors,
    bills,
    summary: {
      rows: rows.length,
      bills: bills.length,
      ready: ok.length,
      errors: bills.filter((b) => b.status === "error").length,
      duplicates: bills.filter((b) => b.status === "duplicate").length,
      newVendors: vendors.filter((v) => !v.supplierId).length,
      grandTotal: r2(ok.reduce((s, b) => s + b.grand, 0)),
      linkedItems,
      totalItems: bills.reduce((s, b) => s + b.items.length, 0),
      partsAligned: bills.flatMap((b) => b.items).filter((i) => i.originalPartNumber).length,
      partsSuggest: bills.flatMap((b) => b.items).filter((i) => i.partMatch.status === "suggest").length,
      partsNew: bills.flatMap((b) => b.items).filter((i) => i.partMatch.status === "new").length,
      multiSoItems: bills.flatMap((b) => b.items).filter((i) => i.extraSoNumbers.length).length,
    },
  };
}

/** What the check found, as the import page reads it. */
export type ImportPreview = Awaited<ReturnType<typeof analyzePurchaseImport>>;
