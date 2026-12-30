export type Tone = "neutral" | "info" | "success" | "warning" | "danger";

export interface StatusInfo {
  label: string;
  tone: Tone;
}

const s = (label: string, tone: Tone): StatusInfo => ({ label, tone });
const DRAFT = s("Draft", "neutral");
const CANCELLED = s("Cancelled", "danger");

/** One wording and one color per document status, shared by lists, forms, and search. */
export const STATUS = {
  RFQ: { draft: DRAFT, sent: s("Sent", "info"), quoted: s("Quoted", "success"), closed: s("Closed", "success"), cancelled: CANCELLED },
  Quotation: { draft: DRAFT, sent: s("Sent", "info"), accepted: s("Accepted", "success"), rejected: s("Rejected", "danger"), expired: s("Expired", "warning"), cancelled: CANCELLED },
  SalesOrder: { draft: DRAFT, confirmed: s("Confirmed", "info"), partially_delivered: s("Partly shipped", "warning"), delivered: s("Delivered", "info"), invoiced: s("Invoiced", "success"), cancelled: CANCELLED },
  Delivery: { draft: DRAFT, in_transit: s("Goods issued", "info"), delivered: s("Arrived", "warning"), accepted: s("Signed by customer", "success"), cancelled: CANCELLED },
  Invoice: { draft: DRAFT, sent: s("Sent", "info"), partial_paid: s("Partially paid", "warning"), paid: s("Paid", "success"), overdue: s("Overdue", "danger"), cancelled: CANCELLED },
  Bill: { draft: DRAFT, received: s("Unpaid", "info"), partial_paid: s("Partially paid", "warning"), paid: s("Paid", "success"), overdue: s("Overdue", "danger"), cancelled: CANCELLED },
  PurchaseRequest: { draft: DRAFT, pending_approval: s("Waiting for approval", "warning"), approved: s("With Purchasing", "info"), rejected: s("Rejected", "danger"), converted_to_po: s("Ordered", "success"), cancelled: CANCELLED },
  PurchaseOrder: { draft: DRAFT, sent: s("Sent to vendor", "info"), confirmed: s("Confirmed by vendor", "info"), partial_received: s("Partially received", "warning"), received: s("Fully received", "success"), invoiced: s("Billed", "success"), cancelled: CANCELLED },
  GoodsReceipt: { draft: DRAFT, received: s("Received", "info"), inspected: s("Inspected", "warning"), accepted: s("Passed inspection", "success"), rejected: s("Rejected", "danger") },
  SupplierClaim: { open: s("To return", "warning"), returned: s("Sent back", "info"), resolved: s("Settled", "success"), rejected: s("Refused by vendor", "danger") },
  PriceInquiry: { draft: DRAFT, open: s("Awaiting quotes", "info"), awarded: s("Vendor chosen", "success"), closed: s("Closed", "success"), cancelled: CANCELLED },
  Project: { planned: s("Planned", "neutral"), in_progress: s("In progress", "info"), on_hold: s("On hold", "warning"), completed: s("Completed", "success"), cancelled: CANCELLED },
  ProjectStage: { pending: s("Not started", "neutral"), in_progress: s("In progress", "info"), completed: s("Completed", "success"), on_hold: s("On hold", "warning") },
  QualityCheck: { pending: s("Not inspected", "warning"), passed: s("Passed", "success"), rework: s("Needs rework", "warning"), failed: s("Failed", "danger") },
  Handover: { draft: s("Not signed", "warning"), signed: s("Signed", "success"), cancelled: CANCELLED },
  WorkHandover: { draft: DRAFT, signed: s("Signed by customer", "success"), cancelled: CANCELLED },
  WorkOrder: { draft: DRAFT, released: s("Released", "info"), in_progress: s("In progress", "warning"), completed: s("Completed", "success"), cancelled: CANCELLED },
  BOM: { draft: DRAFT, active: s("Active", "success"), superseded: s("Superseded", "warning") },
  Leave: { pending: s("Pending", "warning"), approved: s("Approved", "success"), rejected: s("Rejected", "danger"), cancelled: CANCELLED },
  Reimbursement: { pending: s("Pending", "warning"), approved: s("Approved", "info"), rejected: s("Rejected", "danger"), paid: s("Paid", "success") },
  JournalEntry: { draft: DRAFT, posted: s("Posted", "success"), reversed: s("Reversed", "danger") },
  VendorPayment: { recorded: s("Recorded", "info"), cleared: s("Cleared", "success"), reversed: s("Reversed", "danger") },
  Employee: { active: s("Active", "success"), inactive: s("Inactive", "neutral"), resigned: s("Resigned", "danger") },
  Approval: { pending: s("Pending", "warning"), approved: s("Approved", "success"), rejected: s("Rejected", "danger") },
} satisfies Record<string, Record<string, StatusInfo>>;

export type StatusKind = keyof typeof STATUS;

export function statusInfo(kind: StatusKind, status: string): StatusInfo {
  const found = (STATUS[kind] as Record<string, StatusInfo>)[status];
  return found ?? { label: status.replace(/_/g, " "), tone: "neutral" };
}

/** The normal path of a document, drawn as arrows above the sheet. */
export const FLOW: Partial<Record<StatusKind, string[]>> = {
  RFQ: ["draft", "sent", "quoted", "closed"],
  Quotation: ["draft", "sent", "accepted"],
  Delivery: ["draft", "in_transit", "delivered", "accepted"],
  WorkHandover: ["draft", "signed"],
  Invoice: ["draft", "sent", "partial_paid", "paid"],
  Bill: ["draft", "received", "partial_paid", "paid"],
  PurchaseRequest: ["draft", "approved", "converted_to_po"],
  PurchaseOrder: ["draft", "sent", "confirmed", "received", "invoiced"],
  GoodsReceipt: ["draft", "received", "inspected", "accepted"],
  PriceInquiry: ["draft", "open", "awarded", "closed"],
  Project: ["planned", "in_progress", "completed"],
  WorkOrder: ["draft", "released", "in_progress", "completed"],
  BOM: ["draft", "active"],
  Leave: ["pending", "approved"],
  Reimbursement: ["pending", "approved", "paid"],
  JournalEntry: ["draft", "posted"],
  VendorPayment: ["recorded", "cleared"],
};

/** Statuses that are a variation of a stage on the path, drawn in that stage's place. */
export const STAGE_OF: Partial<Record<StatusKind, Record<string, string>>> = {
  Invoice: { overdue: "sent" },
  Bill: { overdue: "received" },
  PurchaseOrder: { partial_received: "received" },
  Project: { on_hold: "in_progress" },
};

const PROGRESS_TONE: Record<string, Tone> = { slate: "neutral", indigo: "info", blue: "info", amber: "warning", green: "success", red: "danger" };
export const progressTone = (tone: string | undefined): Tone => PROGRESS_TONE[tone ?? ""] ?? "neutral";
