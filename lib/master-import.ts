// Client-safe definitions for the master-data importers (sparepart, customer, opening stock).
import { parseNumber } from "./excel-parse";

export type ImportType = "products" | "customers" | "stock";

export interface FieldDef {
  key: string;
  label: string;
  required?: boolean;
  number?: boolean;
  hint?: string;
  synonyms: string[];
}

export const TYPE_INFO: Record<ImportType, { label: string; noun: string; description: string; areas: ("sales" | "purchasing" | "operational")[]; templateName: string }> = {
  products: {
    label: "Products",
    noun: "products",
    description: "Add new products, or update their name, unit, category, and standard price. Opening stock can be filled in at the same time.",
    areas: ["purchasing", "operational"],
    templateName: "sample-import-products.xlsx",
  },
  customers: {
    label: "Customers",
    noun: "customers",
    description: "Add new customers, or complete the address, NPWP, phone, and email of existing ones.",
    areas: ["sales"],
    templateName: "sample-import-customers.xlsx",
  },
  stock: {
    label: "Opening stock",
    noun: "stock rows",
    description: "Set the stock quantity of each product in a warehouse. The difference is recorded as a stock movement.",
    areas: ["purchasing"],
    templateName: "sample-import-opening-stock.xlsx",
  },
};

export const FIELD_DEFS: Record<ImportType, FieldDef[]> = {
  products: [
    { key: "sku", label: "Part number (SKU)", required: true, synonyms: ["nomor part", "part number", "part no", "no part", "sku", "kode barang", "kode"] },
    { key: "name", label: "Item name", required: true, synonyms: ["item name", "nama barang", "nama sparepart", "nama item", "deskripsi", "description", "nama", "barang", "item"] },
    { key: "unit", label: "Unit", synonyms: ["satuan", "uom", "unit"] },
    { key: "category", label: "Category", synonyms: ["kategori", "category", "jenis", "grup"] },
    { key: "price", label: "Standard price", number: true, hint: "Becomes the starting price when this item is chosen on a PO", synonyms: ["standard price", "harga jual standar", "harga jual", "harga standar", "harga", "price"] },
    { key: "description", label: "Description", synonyms: ["description", "note", "keterangan", "catatan", "notes", "remark"] },
    { key: "qty", label: "Opening stock", number: true, hint: "Goes into the warehouse in the Warehouse column", synonyms: ["opening stock", "stok awal", "stok", "stock", "qty", "jumlah", "quantity"] },
    { key: "warehouse", label: "Warehouse", hint: "Warehouse code or name. Empty means the main warehouse", synonyms: ["gudang", "warehouse", "lokasi"] },
  ],
  customers: [
    { key: "name", label: "Customer name", required: true, synonyms: ["customer name", "nama customer", "nama pelanggan", "customer", "pelanggan", "nama perusahaan", "nama"] },
    { key: "code", label: "Code", hint: "Empty means it is created automatically (CUST0xx)", synonyms: ["kode customer", "kode", "code"] },
    { key: "address", label: "Address", synonyms: ["alamat", "address"] },
    { key: "city", label: "City", synonyms: ["kota", "city", "kabupaten"] },
    { key: "province", label: "Province", synonyms: ["provinsi", "province"] },
    { key: "postalCode", label: "Postal code", synonyms: ["kode pos", "postal code", "zip"] },
    { key: "country", label: "Country", synonyms: ["negara", "country"] },
    { key: "phone", label: "Phone", synonyms: ["telepon", "telp", "phone", "no hp", "hp"] },
    { key: "email", label: "Email", synonyms: ["email", "e-mail"] },
    { key: "npwp", label: "NPWP", synonyms: ["npwp", "tax id"] },
    { key: "description", label: "Description", synonyms: ["description", "note", "keterangan", "catatan", "notes", "remark"] },
    { key: "contactName", label: "Contact name (PIC)", synonyms: ["contact name (pic)", "contact name", "nama kontak", "kontak", "pic", "contact"] },
    { key: "contactPhone", label: "Contact phone", synonyms: ["telepon kontak", "hp kontak", "telp pic", "contact phone"] },
    { key: "contactEmail", label: "Contact email", synonyms: ["email kontak", "email pic", "contact email"] },
    { key: "contactPosition", label: "Contact position", synonyms: ["contact position", "jabatan", "posisi", "position"] },
  ],
  stock: [
    { key: "sku", label: "Part number (SKU)", required: true, synonyms: ["nomor part", "part number", "part no", "no part", "sku", "kode barang", "kode"] },
    { key: "qty", label: "Stock quantity", required: true, number: true, synonyms: ["stock quantity", "jumlah stok", "stok awal", "stok", "stock", "qty", "jumlah", "quantity"] },
    { key: "warehouse", label: "Warehouse", hint: "Warehouse code or name. Empty means the main warehouse", synonyms: ["gudang", "warehouse", "lokasi"] },
    { key: "name", label: "Item name (info)", hint: "Only makes the check results easier to read", synonyms: ["item name (info)", "item name", "nama barang", "nama sparepart", "deskripsi", "nama"] },
  ],
};

export const TEMPLATE_ROWS: Record<ImportType, (string | number)[][]> = {
  products: [
    ["Part Number", "Item Name", "Unit", "Category", "Standard Price", "Description", "Opening Stock", "Warehouse"],
    ["6745-71-5120", "TUBE", "pcs", "Komatsu", 1300000, "", 4, "WH-01"],
  ],
  customers: [
    ["Customer Name", "Code", "Address", "City", "Province", "Postal Code", "Phone", "Email", "NPWP", "Contact Name", "Contact Phone", "Contact Email", "Position"],
    ["PT. Example Sejahtera", "", "Jl. Industri No. 5", "Balikpapan", "Kalimantan Timur", "76112", "0542-123456", "purchasing@example.co.id", "01.234.567.8-901.000", "Budi", "0812-3456-7890", "budi@example.co.id", "Purchasing"],
  ],
  stock: [
    ["Part Number", "Stock Quantity", "Warehouse", "Item Name"],
    ["6745-71-5120", 4, "WH-01", "TUBE"],
  ],
};

export type ImportMapping = Record<string, number | undefined>;

const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

export function detectMappingFor(type: ImportType, headers: unknown[]): ImportMapping {
  const heads = headers.map(norm);
  const mapping: ImportMapping = {};
  const used = new Set<number>();
  for (const pass of ["exact", "contains"] as const) {
    for (const f of FIELD_DEFS[type]) {
      if (mapping[f.key] !== undefined) continue;
      for (const syn of f.synonyms) {
        const idx = heads.findIndex((h, i) => !used.has(i) && h !== "" && (pass === "exact" ? h === syn : h.includes(syn)));
        if (idx >= 0) {
          mapping[f.key] = idx;
          used.add(idx);
          break;
        }
      }
    }
  }
  return mapping;
}

export interface MasterRow {
  row: number;
  values: Record<string, string | number | null>;
}

const text = (v: unknown) => (v === null || v === undefined || v instanceof Date ? "" : String(v).trim());

export function buildMasterRows(type: ImportType, data: unknown[][], headerRow: number, mapping: ImportMapping): MasterRow[] {
  const defs = FIELD_DEFS[type];
  const out: MasterRow[] = [];
  for (let i = headerRow + 1; i < data.length; i++) {
    const r = data[i];
    if (!r || r.every((c) => String(c ?? "").trim() === "")) continue;
    const values: MasterRow["values"] = {};
    for (const f of defs) {
      const idx = mapping[f.key];
      const raw = idx === undefined ? undefined : r[idx];
      if (f.number) {
        const n = parseNumber(raw);
        values[f.key] = n;
        if (n === null && text(raw) !== "") values[`${f.key}Raw`] = text(raw);
      } else {
        values[f.key] = text(raw);
      }
    }
    out.push({ row: i + 1, values });
  }
  return out;
}

export interface ImportOptions {
  updateExisting: boolean; // products and customers
  stockMode: "set" | "add"; // stock quantities
}

export type RowAction = "create" | "update" | "skip" | "error";

export interface PreviewRow {
  row: number;
  key: string; // sku or customer name
  label: string; // name shown next to the key
  action: RowAction;
  changes: string[];
  messages: string[];
}

export interface MasterPreview {
  rows: PreviewRow[];
  summary: { total: number; create: number; update: number; skip: number; error: number; newUnits: string[]; newCategories: string[] };
}
