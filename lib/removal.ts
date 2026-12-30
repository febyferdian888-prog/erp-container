import type { Area } from "@/lib/rbac-shared";
import { counted } from "@/lib/format";

/** How a record is deleted, and what the user is told before it happens. */
export interface Removal {
  area: Area[];
  api: string;
  name: (row: never) => string;
  warn: (row: never) => string;
}

const rule = <T>(area: Area[], api: string, name: (row: T) => string, warn: string | ((row: T) => string)): Removal => ({
  area,
  api,
  name: name as Removal["name"],
  warn: (typeof warn === "string" ? () => warn : warn) as Removal["warn"],
});

export const REMOVAL = {
  Customer: rule<{ name: string }>(["sales"], "/api/customers", (c) => `customer ${c.name}`,
    "Past documents for this customer are kept, but the customer can no longer be chosen for new documents."),
  RFQ: rule<{ number: string }>(["sales"], "/api/rfqs", (r) => `RFQ ${r.number}`,
    "Quotations already created from this RFQ are kept. This cannot be undone."),
  Quotation: rule<{ number: string }>(["sales"], "/api/quotations", (q) => `quotation ${q.number}`,
    "The quotation disappears from the list and the reports. This cannot be undone."),
  SalesOrder: rule<{ soNumber: string }>(["sales"], "/api/sales-orders", (o) => `Sales Order ${o.soNumber}`,
    "The order disappears from the list, the sales reports, and the procurement queue. This cannot be undone."),
  Delivery: rule<{ deliveryNumber: string }>(["warehouse"], "/api/deliveries", (d) => `delivery order ${d.deliveryNumber}`,
    "Items on this delivery order count as undelivered again on their Sales Order."),
  WorkHandover: rule<{ number: string }>(["sales", "operational"], "/api/handovers", (h) => `BASTP ${h.number}`,
    "Its Sales Order waits for a new BASTP before it can be invoiced. This number is not used again."),

  Invoice: rule<{ invoiceNumber: string }>(["sales", "finance"], "/api/invoices", (i) => `invoice ${i.invoiceNumber}`,
    "The receivable and journal of this invoice are deleted too. If the invoice is wrong but has already been sent to the customer, changing its status to Cancelled is safer."),
  Payment: rule<{ paymentNumber: string }>(["finance"], "/api/payments", (p) => `receipt ${p.paymentNumber}`,
    "The payment is undone: the balance of its invoice goes back up and its journal is deleted."),
  JournalEntry: rule<{ entryNumber: string }>(["finance"], "/api/journal-entries", (e) => `journal ${e.entryNumber}`,
    "Only draft or reversed journals can be deleted. Posted journals must first be reversed from their page."),
  Account: rule<{ accountCode: string; accountName: string }>(["finance"], "/api/chart-of-accounts", (a) => `account ${a.accountCode} ${a.accountName}`,
    "Past journals that use this account are kept, but the account disappears from the choices and the reports."),

  Bill: rule<{ billNumber: string }>(["finance", "purchasing"], "/api/bills", (b) => `bill ${b.billNumber}`,
    "The payable and journal of this bill are deleted too. Payments already recorded for it are not deleted."),
  VendorPayment: rule<{ paymentNumber: string }>(["finance"], "/api/vendor-payments", (p) => `payment ${p.paymentNumber}`,
    "The balance of its vendor bill goes back up and the payment journal is deleted."),
  GoodsReceipt: rule<{ receiptNumber: string; stockApplied: boolean }>(["warehouse"], "/api/goods-receipts", (g) => `receipt ${g.receiptNumber}`,
    (g) => (g.stockApplied ? "Stock added by this receipt is taken out again, and its goods count as not arrived on the PO." : "This receipt has not added stock yet, so only the draft disappears.")),
  PurchaseRequest: rule<{ requestNumber: string }>(["warehouse"], "/api/purchase-requests", (r) => `request ${r.requestNumber}`,
    "Purchase Orders already created from this request are kept. This cannot be undone."),
  PurchaseOrder: rule<{ poNumber: string }>(["purchasing"], "/api/purchase-orders", (p) => `Purchase Order ${p.poNumber}`,
    "Items on this PO count as not purchased again on their Sales Order. Vendor bills already recorded are not deleted."),
  PriceInquiry: rule<{ number: string }>(["purchasing"], "/api/price-inquiries", (r) => `price inquiry ${r.number}`,
    "POs already created from this comparison are not deleted."),
  Supplier: rule<{ name: string }>(["purchasing"], "/api/suppliers", (s) => `vendor ${s.name}`,
    "Past documents with this vendor are kept, but the vendor can no longer be chosen for new POs and bills."),
  Warehouse: rule<{ name: string; stocks: unknown[] }>(["warehouse"], "/api/warehouses", (w) => `warehouse ${w.name}`,
    (w) => (w.stocks.length ? `${counted(w.stocks.length, "item type")} still recorded in this warehouse. The stock records are kept, but the warehouse can no longer be chosen.` : "This warehouse is empty and can no longer be chosen.")),

  Product: rule<{ sku: string }>(["operational", "purchasing", "warehouse"], "/api/products", (p) => `product ${p.sku}`,
    "Past documents keep the item name, but this product can no longer be chosen. If it is only no longer sold, deactivating it is safer."),
  Project: rule<{ projectName: string }>(["operational"], "/api/projects", (p) => `project ${p.projectName}`,
    "Work orders, BOMs, and cost records of this project are not deleted, but the project disappears from the lists and reports."),
  BOM: rule<{ bomNumber: string }>(["operational"], "/api/boms", (b) => `BOM ${b.bomNumber}`,
    "Its material list disappears from the project. This cannot be undone."),
  WorkOrder: rule<{ orderNumber: string }>(["operational"], "/api/work-orders", (w) => `work order ${w.orderNumber}`,
    "This work order disappears from its project. This cannot be undone."),

  Employee: rule<{ name: string }>(["hr"], "/api/employees", (e) => `employee ${e.name}`,
    "The leave and reimbursement history is kept. If the person has left, changing the status to Resigned is more accurate."),
  Leave: rule<{ employee: { name: string } }>(["hr"], "/api/leaves", (l) => `leave for ${l.employee.name}`,
    "This request is deleted permanently, including its approval record."),
  Reimbursement: rule<{ reimbursementNumber: string }>(["hr"], "/api/reimbursements", (r) => `reimbursement ${r.reimbursementNumber}`,
    "This request is deleted permanently, including its payment record."),
};

/** Asks for confirmation text and deletes; shared by the lists and the record page. */
export const describe = (removal: Removal, row: unknown) => ({ name: removal.name(row as never), warn: removal.warn(row as never) });
