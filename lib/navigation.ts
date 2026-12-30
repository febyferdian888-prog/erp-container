import { can, pageAllowed, type Area, type Permissions } from "@/lib/rbac-shared";

export type AppKey =
  | "ringkasan" | "penjualan" | "pengadaan" | "gudang" | "operasional" | "keuangan"
  | "sdm" | "laporan" | "approval" | "pengaturan";

export interface NavLink {
  label: string;
  href: string;
  /** Extra words people type when they look for this page. */
  find?: string;
  /** The "new document" page behind this list, offered in search. */
  create?: { label: string; href: string; area: Area[] };
}

export interface NavGroup {
  label: string;
  items: NavLink[];
}

export type NavEntry = NavLink | NavGroup;

export interface AppEntry {
  key: AppKey;
  label: string;
  href: string;
  color: string;
  menu: NavEntry[];
}

export const isGroup = (entry: NavEntry): entry is NavGroup => "items" in entry;

const PRODUCTS: NavLink = {
  label: "Products & parts", href: "/operational/products", find: "sku sparepart barang material",
  create: { label: "New product", href: "/operational/products/new", area: ["operational", "purchasing", "warehouse"] },
};
const REQUESTS: NavLink = {
  label: "Purchase Requests", href: "/supply-chain/purchase-requests", find: "pr permintaan pembelian",
  create: { label: "New Purchase Request", href: "/supply-chain/purchase-requests/new", area: ["warehouse"] },
};
const RECEIPTS: NavLink = {
  label: "Goods receipts", href: "/supply-chain/goods-receipts", find: "goods receipt barang datang gr",
  create: { label: "New goods receipt", href: "/supply-chain/goods-receipts/new", area: ["warehouse"] },
};
const DELIVERIES: NavLink = {
  label: "Delivery orders", href: "/sales/delivery", find: "pengiriman surat jalan goods issue gi",
  create: { label: "New Delivery order", href: "/sales/delivery/new", area: ["warehouse"] },
};
const HANDOVERS: NavLink = {
  label: "BASTP", href: "/sales/handovers", find: "berita acara serah terima hasil pekerjaan jasa bast handover service",
  create: { label: "New BASTP", href: "/sales/handovers/new", area: ["sales", "operational"] },
};
const INVOICES: NavLink = {
  label: "Invoices", href: "/finance/invoices", find: "tagihan pelanggan faktur",
  create: { label: "New invoice", href: "/finance/invoices/new", area: ["sales", "finance"] },
};
const CLAIMS: NavLink = { label: "Vendor claims", href: "/supply-chain/claims", find: "retur klaim ganti barang cacat" };
const BILLS: NavLink = {
  label: "Vendor bills", href: "/supply-chain/bills", find: "bill utang hutang faktur",
  create: { label: "New vendor bill", href: "/supply-chain/bills/new", area: ["finance", "purchasing"] },
};
const VENDOR_PAYMENTS: NavLink = {
  label: "Vendor payments", href: "/supply-chain/vendor-payments", find: "bayar transfer",
  create: { label: "New vendor payment", href: "/supply-chain/vendor-payments/new", area: ["finance"] },
};

export const APPS: AppEntry[] = [
  {
    key: "ringkasan", label: "Summary", href: "/dashboard", color: "#3a4350",
    menu: [{ label: "Summary", href: "/dashboard", find: "dashboard beranda" }],
  },
  {
    key: "penjualan", label: "Sales", href: "/sales", color: "#c52630",
    menu: [
      { label: "Workspace", href: "/sales", find: "tugas sales" },
      { label: "Pipeline", href: "/sales/pipeline", find: "peluang follow up" },
      {
        label: "Quotations",
        items: [
          { label: "Customer RFQs", href: "/sales/rfq", find: "permintaan penawaran", create: { label: "New RFQ", href: "/sales/rfq/new", area: ["sales"] } },
          { label: "Quotations", href: "/sales/quotations", find: "quotation", create: { label: "New quotation", href: "/sales/quotations/new", area: ["sales"] } },
        ],
      },
      {
        label: "Orders",
        items: [
          { label: "Sales Orders", href: "/sales/orders", find: "so pesanan po pelanggan", create: { label: "New Sales Order", href: "/sales/orders/new", area: ["sales"] } },
          DELIVERIES,
          HANDOVERS,
          INVOICES,
        ],
      },
      { label: "Customers", href: "/sales/customers", find: "customer", create: { label: "New customer", href: "/sales/customers/new", area: ["sales"] } },
      { label: "Reports", href: "/reports/sales", find: "monitoring penjualan" },
    ],
  },
  {
    key: "pengadaan", label: "Procurement", href: "/supply-chain", color: "#1f5a96",
    menu: [
      { label: "Workspace", href: "/supply-chain", find: "tugas scm purchasing" },
      {
        label: "Purchasing",
        items: [
          REQUESTS,
          { label: "Price comparison", href: "/supply-chain/price-inquiries", find: "permintaan harga vendor", create: { label: "New price inquiry", href: "/supply-chain/price-inquiries/new", area: ["purchasing"] } },
          { label: "Purchase Orders", href: "/supply-chain/purchase-orders", find: "po pembelian", create: { label: "New Purchase Order", href: "/supply-chain/purchase-orders/new", area: ["purchasing"] } },
          { label: "Purchase price history", href: "/supply-chain/price-history", find: "harga vendor termurah" },
        ],
      },
      { label: "Arrivals", items: [RECEIPTS, CLAIMS] },
      { label: "Bills", items: [BILLS, VENDOR_PAYMENTS] },
      {
        label: "Master data",
        items: [
          { label: "Vendors", href: "/supply-chain/suppliers", find: "supplier pemasok", create: { label: "New vendor", href: "/supply-chain/suppliers/new", area: ["purchasing"] } },
          PRODUCTS,
          { label: "Import purchase summary", href: "/supply-chain/import", find: "excel upload" },
        ],
      },
    ],
  },
  {
    key: "gudang", label: "Warehouse", href: "/warehouse", color: "#8a5a2b",
    menu: [
      { label: "Workspace", href: "/warehouse", find: "tugas gudang inventory" },
      REQUESTS,
      { label: "Incoming", items: [RECEIPTS, CLAIMS] },
      DELIVERIES,
      {
        label: "Inventory",
        items: [
          { label: "Stock", href: "/supply-chain/stock", find: "stock persediaan stok minimum" },
          { label: "Stock movements", href: "/supply-chain/stock/movements", find: "stock movement keluar masuk", create: { label: "New stock movement", href: "/supply-chain/stock/movements/new", area: ["warehouse"] } },
          { label: "Warehouses", href: "/supply-chain/warehouses", find: "warehouse", create: { label: "New warehouse", href: "/supply-chain/warehouses/new", area: ["warehouse"] } },
          PRODUCTS,
        ],
      },
    ],
  },
  {
    key: "operasional", label: "Operations", href: "/operational", color: "#d9621b",
    menu: [
      { label: "Workspace", href: "/operational", find: "bengkel fabrikasi" },
      { label: "Projects", href: "/operational/projects", find: "project fabrikasi", create: { label: "New project", href: "/operational/projects/new", area: ["operational"] } },
      { label: "Work orders", href: "/operational/work-orders", find: "work order perintah kerja", create: { label: "New work order", href: "/operational/work-orders/new", area: ["operational"] } },
      { label: "BOMs", href: "/operational/boms", find: "bill of material kebutuhan", create: { label: "New BOM", href: "/operational/boms/new", area: ["operational"] } },
      HANDOVERS,
      PRODUCTS,
    ],
  },
  {
    key: "keuangan", label: "Finance", href: "/finance", color: "#1e7a55",
    menu: [
      { label: "Workspace", href: "/finance", find: "tugas finance" },
      {
        label: "Customers",
        items: [
          INVOICES,
          { label: "Receipts", href: "/finance/kwitansi", find: "pembayaran pelanggan receipt", create: { label: "New receipt", href: "/finance/kwitansi/new", area: ["finance"] } },
          { label: "Collections", href: "/finance/collections", find: "piutang aging jatuh tempo" },
        ],
      },
      { label: "Vendors", items: [BILLS, VENDOR_PAYMENTS] },
      {
        label: "Accounting",
        items: [
          { label: "Journals", href: "/finance/journal-entries", find: "journal entry", create: { label: "New journal", href: "/finance/journal-entries/new", area: ["finance"] } },
          { label: "Chart of accounts", href: "/finance/chart-of-accounts", find: "coa chart of accounts", create: { label: "New account", href: "/finance/chart-of-accounts/new", area: ["finance"] } },
        ],
      },
      {
        label: "Reports",
        items: [
          { label: "Financial reports", href: "/finance/reports", find: "laba rugi neraca" },
          { label: "Cash projection", href: "/finance/cash-projection", find: "cash flow arus kas" },
        ],
      },
    ],
  },
  {
    key: "sdm", label: "HR", href: "/hr", color: "#7a4a78",
    menu: [
      { label: "Workspace", href: "/hr", find: "tugas hr human resources" },
      { label: "Employees", href: "/hr/employees", find: "employee pegawai", create: { label: "New employee", href: "/hr/employees/new", area: ["hr"] } },
      { label: "Leave", href: "/hr/leaves", find: "leave izin", create: { label: "New leave request", href: "/hr/leaves/new", area: ["hr"] } },
      { label: "Reimbursements", href: "/hr/reimbursements", find: "klaim biaya", create: { label: "New reimbursement", href: "/hr/reimbursements/new", area: ["hr"] } },
    ],
  },
  {
    key: "laporan", label: "Reports", href: "/reports", color: "#14757f",
    menu: [
      { label: "Overview", href: "/reports" },
      { label: "Sales", href: "/reports/sales", find: "monitoring penjualan" },
      { label: "Finance", href: "/finance/reports", find: "laba rugi neraca" },
      { label: "Cash projection", href: "/finance/cash-projection" },
    ],
  },
  {
    key: "approval", label: "Approvals", href: "/approvals", color: "#b98207",
    menu: [{ label: "Approvals", href: "/approvals", find: "approval setujui" }],
  },
  {
    key: "pengaturan", label: "Settings", href: "/settings", color: "#5c6775",
    menu: [
      { label: "Overview", href: "/settings" },
      { label: "Company", href: "/settings/company", find: "company alamat npwp" },
      { label: "Team & roles", href: "/settings/team", find: "user pengguna akses" },
      {
        label: "Data",
        items: [
          { label: "Import data", href: "/settings/import", find: "excel upload" },
          { label: "Download data", href: "/settings/backup", find: "backup cadangan ekspor excel" },
          { label: "Audit log", href: "/settings/audit-log", find: "riwayat perubahan" },
        ],
      },
      { label: "My account", href: "/settings/account", find: "password kata sandi" },
    ],
  },
];

export const linksOf = (app: AppEntry): NavLink[] => app.menu.flatMap((entry) => (isGroup(entry) ? entry.items : [entry]));

/** Apps and menu entries the current roles may open. */
export function visibleApps(perms: Permissions | null): AppEntry[] {
  if (!perms) return APPS;
  return APPS.filter((app) => pageAllowed(app.href, perms)).map((app) => ({
    ...app,
    menu: app.menu
      .map((entry) => (isGroup(entry) ? { ...entry, items: entry.items.filter((i) => pageAllowed(i.href, perms)) } : entry))
      .filter((entry) => (isGroup(entry) ? entry.items.length > 0 : pageAllowed(entry.href, perms))),
  }));
}

/** The menu link a path belongs to; the longest matching address wins. */
export function activeLink(app: AppEntry, pathname: string): NavLink | null {
  let best: NavLink | null = null;
  for (const link of linksOf(app)) {
    const hit = link.href === app.href ? pathname === link.href : pathname === link.href || pathname.startsWith(link.href + "/");
    if (hit && (!best || link.href.length > best.href.length)) best = link;
  }
  return best;
}

/**
 * Some pages live in two apps (vendor bills in Pengadaan and Keuangan).
 * The app the user came from keeps its menu when it also lists the page.
 */
export function activeApp(apps: AppEntry[], pathname: string, previous: AppKey | null): AppEntry | null {
  const before = apps.find((a) => a.key === previous);
  if (before && activeLink(before, pathname)) return before;
  const byPrefix = apps
    .filter((a) => pathname === a.href || pathname.startsWith(a.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0];
  return byPrefix ?? apps.find((a) => activeLink(a, pathname)) ?? null;
}

export function mayCreate(link: NavLink, perms: Permissions | null) {
  return !!link.create && !!perms && can(perms, link.create.area, "edit");
}
