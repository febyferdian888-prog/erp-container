// Role definitions and route rules. No server imports, so client components can use it too.

export type Area = "sales" | "purchasing" | "warehouse" | "finance" | "operational" | "hr" | "reports" | "admin";
export type Level = "none" | "view" | "edit";
export type Permissions = Record<Area, Level>;

export const AREAS: { key: Area; label: string }[] = [
  { key: "sales", label: "Sales" },
  { key: "purchasing", label: "Procurement" },
  { key: "warehouse", label: "Warehouse & stock" },
  { key: "finance", label: "Finance" },
  { key: "operational", label: "Operations" },
  { key: "hr", label: "HR" },
  { key: "reports", label: "Reports" },
  { key: "admin", label: "Settings & team" },
];

const none: Permissions = { sales: "none", purchasing: "none", warehouse: "none", finance: "none", operational: "none", hr: "none", reports: "none", admin: "none" };
const all = (level: Level): Permissions => ({ sales: level, purchasing: level, warehouse: level, finance: level, operational: level, hr: level, reports: level, admin: level });

export const ROLES: { name: string; description: string; perms: Permissions }[] = [
  { name: "Owner", description: "Full access to every module and setting", perms: all("edit") },
  { name: "Admin", description: "Full access, including managing the team", perms: all("edit") },
  { name: "Sales", description: "Manages RFQs, quotations, Sales Orders, and invoices", perms: { ...none, sales: "edit", warehouse: "view", reports: "view" } },
  { name: "Purchasing", description: "Manages vendor RFQs, POs, vendor claims, and vendor bills", perms: { ...none, purchasing: "edit", warehouse: "view" } },
  { name: "Warehouse", description: "Manages stock, purchase requests, goods receipts, and goods issues", perms: { ...none, warehouse: "edit" } },
  { name: "Finance", description: "Manages invoices, receipts, vendor bills, journals, and financial reports", perms: { ...none, finance: "edit", sales: "view", purchasing: "view", warehouse: "view", reports: "edit" } },
  { name: "Operational", description: "Manages projects, BOMs, and work orders", perms: { ...none, operational: "edit", sales: "view", purchasing: "view", warehouse: "view" } },
  { name: "HR", description: "Manages employees, leave, and reimbursements", perms: { ...none, hr: "edit" } },
  { name: "Viewer", description: "View only, cannot change anything. HR and settings are hidden", perms: { ...all("view"), hr: "none", admin: "none" } },
];

const RANK: Record<Level, number> = { none: 0, view: 1, edit: 2 };

export function permissionsFor(roleNames: string[]): Permissions {
  const out: Permissions = { ...none };
  for (const name of roleNames) {
    const role = ROLES.find((r) => r.name.toLowerCase() === name.toLowerCase());
    if (!role) continue;
    for (const a of Object.keys(out) as Area[]) {
      if (RANK[role.perms[a]] > RANK[out[a]]) out[a] = role.perms[a];
    }
  }
  return out;
}

export function can(perms: Permissions, areas: Area[] | "any", level: Exclude<Level, "none">) {
  if (areas === "any") return Object.values(perms).some((l) => RANK[l] >= RANK.view);
  return areas.some((a) => RANK[perms[a]] >= RANK[level]);
}

// Which area(s) a page needs. First matching prefix wins.
const PAGE_RULES: { prefix: string; areas: Area[] | "any" }[] = [
  { prefix: "/settings/team", areas: ["admin"] },
  { prefix: "/settings/audit-log", areas: ["admin"] },
  { prefix: "/settings", areas: "any" },
  { prefix: "/approvals", areas: "any" },
  { prefix: "/dashboard", areas: ["reports"] },
  { prefix: "/reports/sales", areas: ["reports", "finance"] },
  { prefix: "/reports", areas: ["reports", "finance"] },
  { prefix: "/sales/delivery", areas: ["sales", "warehouse"] },
  { prefix: "/sales/handovers", areas: ["sales", "operational"] },
  { prefix: "/sales", areas: ["sales"] },
  { prefix: "/warehouse", areas: ["warehouse"] },
  { prefix: "/supply-chain/bills", areas: ["finance", "purchasing"] },
  { prefix: "/supply-chain/vendor-payments", areas: ["finance"] },
  { prefix: "/supply-chain/import", areas: ["finance", "purchasing"] },
  { prefix: "/supply-chain/purchase-requests", areas: ["purchasing", "warehouse"] },
  { prefix: "/supply-chain/goods-receipts", areas: ["purchasing", "warehouse"] },
  { prefix: "/supply-chain/sales-orders", areas: ["purchasing", "warehouse"] },
  { prefix: "/supply-chain/claims", areas: ["purchasing", "warehouse"] },
  { prefix: "/supply-chain/stock", areas: ["warehouse", "purchasing", "finance"] },
  { prefix: "/supply-chain/warehouses", areas: ["warehouse", "purchasing"] },
  { prefix: "/supply-chain", areas: ["purchasing", "finance"] },
  { prefix: "/operational/products", areas: ["operational", "purchasing", "warehouse"] },
  { prefix: "/operational", areas: ["operational"] },
  { prefix: "/finance/invoices", areas: ["finance", "sales"] },
  { prefix: "/finance", areas: ["finance"] },
  { prefix: "/hr", areas: ["hr"] },
];

export function pageAllowed(pathname: string, perms: Permissions) {
  const rule = PAGE_RULES.find((r) => pathname === r.prefix || pathname.startsWith(r.prefix + "/"));
  if (!rule) return true;
  return can(perms, rule.areas, "view");
}
