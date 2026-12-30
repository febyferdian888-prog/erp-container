/**
 * The company's business process, as locks between documents. No server imports, so
 * client components can use it too. The checks themselves live in lib/flow-gate.ts.
 *
 * Records created since the rules went live carry `flow = FLOW`. Older records have
 * `flow = null` and are never locked: they were finished under the previous routine.
 */
export const FLOW = 1;

export type RuleKey = "order.quotation" | "order.goods" | "order.delivery" | "order.payment" | "po.request" | "invoice.validation";

export interface Rule {
  /** The kind of document an exception is written on. */
  type: "SalesOrder" | "PurchaseOrder" | "Invoice";
  /** What an exception lets through, used in the dialog and the history. */
  allows: string;
}

export const RULES: Record<RuleKey, Rule> = {
  "order.quotation": { type: "SalesOrder", allows: "Confirm this Sales Order without a quotation" },
  "order.goods": { type: "SalesOrder", allows: "Issue goods for this order without stock or a goods receipt" },
  "order.delivery": { type: "SalesOrder", allows: "Invoice this order before the customer has signed for the goods or the work" },
  "order.payment": { type: "SalesOrder", allows: "Ship this order before the customer has paid" },
  "po.request": { type: "PurchaseOrder", allows: "Send this PO without a Purchase Request" },
  "invoice.validation": { type: "Invoice", allows: "Record a payment before the customer has confirmed the invoice" },
};

export const isRule = (key: unknown): key is RuleKey => typeof key === "string" && key in RULES;

/** Roles that may let a document pass a lock, always with a written reason. */
export const EXCEPTION_ROLES = ["Owner", "Admin"];

/** A step that is closed for now: which rule, on which record, and what still has to happen. */
export interface Lock {
  rule: RuleKey;
  type: Rule["type"];
  id: string;
  message: string;
}

export interface GrantedException {
  rule: RuleKey;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface FlowState {
  /** False for records from before the rules, which are never locked. */
  applies: boolean;
  locks: Lock[];
  /** Steps further along that would be closed today. An Owner may open them ahead of time. */
  later: Lock[];
  exceptions: GrantedException[];
}
