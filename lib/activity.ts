import { isRule, RULES } from "@/lib/flow";
import { rupiah, tanggal } from "@/lib/format";
import { EXECUTION, GENDER, LEAVE, MARITAL, METHOD, word } from "@/lib/labels";
import type { Area } from "@/lib/rbac-shared";
import { STATUS, statusInfo, type StatusKind, type Tone } from "@/lib/status";

export interface ActivityItem {
  id: string;
  who: string;
  at: string;
  text: string;
  changes: { label: string; from: string; to: string }[];
}

/** Whose view rights open the history of each kind of record. */
export const HISTORY_AREA: Record<string, Area[]> = {
  RFQ: ["sales"], Quotation: ["sales"], SalesOrder: ["sales"], Delivery: ["sales", "warehouse"], WorkHandover: ["sales", "operational"], Customer: ["sales"],
  Invoice: ["sales", "finance"], Payment: ["finance"],
  Bill: ["finance", "purchasing"],
  PurchaseRequest: ["purchasing", "warehouse"], PurchaseOrder: ["purchasing"], GoodsReceipt: ["purchasing", "warehouse"], PriceInquiry: ["purchasing"], Supplier: ["purchasing"], Warehouse: ["purchasing", "warehouse"],
  Product: ["operational", "purchasing", "warehouse"],
  Project: ["operational"], WorkOrder: ["operational"],
  Employee: ["hr"],
};

type Kind = "text" | "money" | "date" | "percent" | "yes";
const field = (label: string, kind: Kind = "text") => ({ label, kind });

/** Only fields a reader of the document already sees on its page. */
const FIELDS: Record<string, { label: string; kind: Kind }> = {
  number: field("Number"), poNumber: field("PO number"), soNumber: field("SO number"), invoiceNumber: field("Invoice number"), billNumber: field("Bill number"),
  deliveryNumber: field("Delivery order number"), receiptNumber: field("Receipt number"), requestNumber: field("Request number"), paymentNumber: field("Payment number"),
  projectNumber: field("Project number"), orderNumber: field("Work order number"), employeeNumber: field("Employee number"), vendorInvoiceNumber: field("Vendor invoice no."),
  name: field("Name"), code: field("Code"), sku: field("Code"), title: field("Title"), projectName: field("Project name"), description: field("Description"), notes: field("Note"),
  email: field("Email"), phone: field("Phone"), address: field("Address"), city: field("City"), province: field("Province"), postalCode: field("Postal code"), npwp: field("NPWP"),
  bankName: field("Bank"), bankAccount: field("Bank account"), picName: field("Contact name"), pic: field("PIC"), salesPic: field("Sales PIC"), collectionsPic: field("Collections PIC"),
  requestDate: field("Request date", "date"), targetDate: field("Target", "date"), requiredDate: field("Needed by", "date"), quotationDate: field("Quotation date", "date"), expiryDate: field("Valid until", "date"),
  poDate: field("PO date", "date"), deliveryDate: field("Delivery date", "date"), invoiceDate: field("Invoice date", "date"), dueDate: field("Due date", "date"), billDate: field("Bill date", "date"),
  receiptDate: field("Date received", "date"), paymentDate: field("Payment date", "date"), startDate: field("Start", "date"), targetEndDate: field("Target completion", "date"), actualEndDate: field("Completed", "date"),
  inquiryDate: field("Request date", "date"), neededDate: field("Needed by", "date"), targetCloseDate: field("Target close", "date"), nextFollowUpAt: field("Follow-up", "date"),
  taxInvoiceNumber: field("Tax invoice number"), taxInvoiceDate: field("Tax invoice date", "date"), vendorTaxInvoiceNumber: field("Vendor tax invoice"), pphProofNumber: field("PPh withholding slip"),
  spmkNumber: field("SPMK number"), spmkDate: field("SPMK date", "date"), handoverDate: field("BASTP date", "date"), place: field("Signed at"), works: field("Finished work"),
  handedByName: field("Name for our company"), handedByTitle: field("Position"), receivedByTitle: field("Position at the customer"),
  paymentTerms: field("Payment terms"), shipToAddress: field("Delivery address"), shippingAddress: field("Delivery address"), vehicleNumber: field("Vehicle"), driverName: field("Driver"),
  receivedByName: field("Recipient"), inspectedByName: field("Inspector"), requestedBy: field("Requested by"), department: field("Department"), position: field("Position"), responsible: field("Person in charge"),
  method: field("Payment method"), leaveType: field("Leave type"),
  totalAmount: field("Tax base", "money"), taxAmount: field("PPN", "money"), pphAmount: field("PPh", "money"), grandTotal: field("Total", "money"), paidAmount: field("Paid so far", "money"), amount: field("Amount", "money"),
  budget: field("Budget", "money"), standardPrice: field("Standard price", "money"),
  ppnPercent: field("PPN rate", "percent"), pphPercent: field("PPh rate", "percent"), dpPercent: field("DP", "percent"), probability: field("Chance", "percent"),
  isActive: field("Active", "yes"), status: field("Status"),
};

/** Fields only the audit log shows, on top of the ones above. */
const MORE: Record<string, { label: string; kind: Kind }> = {
  country: field("Country"), brand: field("Brand"), classification: field("Classification"), interchange: field("Alternative parts"), currency: field("Currency"),
  createdBy: field("Created by"), uploadedBy: field("Uploaded by"), fileName: field("File name"), documentLabel: field("Document"), approverRole: field("Decided by role"),
  validityDays: field("Validity (days)"), revisionNumber: field("Revision"), winLossReason: field("Reason"), estimatedMarginPercent: field("Estimated margin", "percent"),
  pphProofDate: field("Withholding slip date", "date"), pphRemittedAt: field("PPh remitted", "date"), approvedAt: field("Decided", "date"), inspectedAt: field("Inspected", "date"),
  dateOfBirth: field("Date of birth", "date"), hireDate: field("Start date", "date"), resignDate: field("Resigned", "date"), gender: field("Gender"), maritalStatus: field("Marital status"),
  executionMethod: field("Carried out by"), estimatedCostToComplete: field("Remaining cost estimate", "money"), estimatedCostNote: field("Remaining cost note"),
  shipmentByName: field("Shipped by"), acknowledgedByName: field("Acknowledged by"), stockApplied: field("Stock recorded", "yes"), autoCreated: field("Created automatically", "yes"),
  procurementSkippedAt: field("Procurement skipped", "date"), deliveryDebtAt: field("Back order since", "date"), deliveryDebtNote: field("Back order note"),
  issuedAt: field("Goods issued", "date"), receivedAt: field("Signed by the customer", "date"), validatedAt: field("Confirmed by the customer", "date"), validatedByName: field("Confirmed by"),
  billing: field("Billing"), kind: field("Type"),
  returnedAt: field("Sent back", "date"), returnReference: field("Return reference"), reason: field("Reason"), minimumStock: field("Minimum level"),
  role: field("Role"), member: field("User"),
};

/** Links to other records: only that they changed is worth saying, not their internal id. */
const LINKS: Record<string, string> = {
  customerId: "Customer", supplierId: "Vendor", poId: "Purchase Order", soId: "Sales Order", invoiceId: "Invoice", warehouseId: "Warehouse", projectId: "Project",
  categoryId: "Category", unitId: "Unit", quotationId: "Quotation", rfqId: "RFQ", prId: "Purchase Request",
};

function readable(type: string, key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "empty";
  const text = String(value);
  if (key === "status") return type in STATUS ? statusInfo(type as StatusKind, text).label : text;
  if (key === "method") return word(METHOD, text);
  if (key === "leaveType") return word(LEAVE, text);
  if (key === "executionMethod") return word(EXECUTION, text);
  if (key === "gender") return word(GENDER, text);
  if (key === "maritalStatus") return word(MARITAL, text);
  switch ((FIELDS[key] ?? MORE[key]).kind) {
    case "money": return rupiah(text);
    case "date": return tanggal(text) || text;
    case "percent": return `${Number(text)}%`;
    case "yes": return text === "true" ? "yes" : "no";
    default: return text.length > 90 ? `${text.slice(0, 90)}…` : text;
  }
}

const read = (json: string | null): Record<string, unknown> => {
  try {
    return json ? JSON.parse(json) : {};
  } catch {
    return {};
  }
};

interface LogRow {
  id: string;
  action: string;
  oldValue: string | null;
  newValue: string | null;
  description: string | null;
  actorLabel: string | null;
  createdAt: Date;
  user: { name: string | null; email: string } | null;
}

export function describeActivity(type: string, row: LogRow): ActivityItem {
  const before = read(row.oldValue);
  const after = read(row.newValue);
  const changes = row.action === "UPDATE"
    ? Object.keys(after).filter((k) => k in FIELDS).map((k) => ({ label: FIELDS[k].label, from: readable(type, k, before[k]), to: readable(type, k, after[k]) })).filter((c) => c.from !== c.to)
    : [];
  const items = row.action === "UPDATE" && /Items changed|Item diubah/.test(row.description ?? "");
  const text = row.action === "CREATE" ? "created this data"
    : row.action === "DELETE" ? "deleted this data"
    : changes.length ? "changed fields"
    : items ? "saved the item list again" : "updated the data";
  return { id: row.id, who: row.user?.name || row.user?.email || row.actorLabel || "System", at: row.createdAt.toISOString(), text, changes };
}

/** Kinds of records in the audit log, with the page that shows one. */
export const LOGGED: Record<string, { label: string; page?: string }> = {
  RFQ: { label: "RFQ", page: "/sales/rfq" }, Quotation: { label: "Quotation", page: "/sales/quotations" }, SalesOrder: { label: "Sales Order", page: "/sales/orders" },
  Delivery: { label: "Delivery order", page: "/sales/delivery" }, WorkHandover: { label: "BASTP", page: "/sales/handovers" }, Customer: { label: "Customer", page: "/sales/customers" },
  Invoice: { label: "Invoice", page: "/finance/invoices" }, Payment: { label: "Payment" }, Bill: { label: "Vendor bill", page: "/supply-chain/bills" },
  PurchaseRequest: { label: "Purchase Request", page: "/supply-chain/purchase-requests" }, PriceInquiry: { label: "Price comparison", page: "/supply-chain/price-inquiries" },
  PurchaseOrder: { label: "Purchase Order", page: "/supply-chain/purchase-orders" }, GoodsReceipt: { label: "Goods receipt", page: "/supply-chain/goods-receipts" },
  SupplierClaim: { label: "Vendor claim" }, StageException: { label: "Exception" },
  Supplier: { label: "Vendor", page: "/supply-chain/suppliers" }, Warehouse: { label: "Warehouse", page: "/supply-chain/warehouses" }, Product: { label: "Product", page: "/operational/products" },
  Project: { label: "Project", page: "/operational/projects" }, WorkOrder: { label: "Work order", page: "/operational/work-orders" }, Employee: { label: "Employee", page: "/hr/employees" },
  Approval: { label: "Approval" }, Attachment: { label: "Attachments" }, UserMembership: { label: "Team member" }, Account: { label: "Password" }, Export: { label: "Data download" }, Import: { label: "Import data" },
};

export const LOG_ACTION: Record<string, { label: string; tone: Tone }> = {
  CREATE: { label: "Created", tone: "success" }, UPDATE: { label: "Edited", tone: "info" }, DELETE: { label: "Deleted", tone: "danger" },
  EXPORT: { label: "Downloaded", tone: "neutral" }, IMPORT: { label: "Imported", tone: "neutral" },
  PASSWORD_CHANGE: { label: "Password changed", tone: "warning" }, PASSWORD_RESET: { label: "Password reset", tone: "warning" },
};

export interface LogItem {
  id: string;
  at: string;
  who: string;
  action: string;
  type: string;
  name: string;
  /** Page of the record, unless it was deleted or has none. */
  href: string | null;
  changes: { label: string; from: string; to: string }[];
  /** Other records this one was tied to or cut loose from. */
  relinked: string[];
}

/** Payments from customers (Kwitansi or KW) and to vendors (BP) share one table; an edited row only names what changed, so its number decides. */
function paymentPage(number: string | null, of: Record<string, unknown>) {
  if (of.supplierId || number?.startsWith("BP")) return "/supply-chain/vendor-payments";
  if (of.customerId || /^KW|Kwitansi/.test(number ?? "")) return "/finance/kwitansi";
}

/** One line of the audit log in words; `names` turns user and role ids into names. */
export function describeLog(row: LogRow & { entityType: string; entityId: string }, names: Map<string, string>): LogItem {
  const type = row.entityType;
  const sides = [read(row.oldValue), read(row.newValue)].map((side) => ({
    ...side,
    ...(side.roleId ? { role: names.get(String(side.roleId)) } : {}),
    ...(side.userId ? { member: names.get(String(side.userId)) } : {}),
  }) as Record<string, unknown>);
  const [before, after] = sides;
  const keys = [...new Set(sides.flatMap(Object.keys))];
  const said = (key: string, value: unknown) => (value === null || value === undefined || value === "" ? "" : readable(type, key, value));
  const page = type === "Payment" ? paymentPage(row.description, { ...before, ...after }) : LOGGED[type]?.page;
  return {
    id: row.id,
    at: row.createdAt.toISOString(),
    who: row.user?.name || row.user?.email || (row.actorLabel ? `${row.actorLabel} (automatic)` : "System"),
    action: row.action,
    type,
    name: (type === "StageException" && isRule(row.description) ? RULES[row.description].allows : row.description) || String(before.member ?? after.member ?? names.get(row.entityId) ?? ""),
    href: page && row.action !== "DELETE" ? `${page}/${row.entityId}` : null,
    changes: keys.filter((k) => k in FIELDS || k in MORE).map((k) => ({ label: (FIELDS[k] ?? MORE[k]).label, from: said(k, before[k]), to: said(k, after[k]) })).filter((c) => c.from !== c.to),
    relinked: row.action === "UPDATE" ? keys.filter((k) => k in LINKS).map((k) => LINKS[k]) : [],
  };
}
