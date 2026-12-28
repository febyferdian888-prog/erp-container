/** Words shown for coded values stored in the database. */
export const METHOD: Record<string, string> = { transfer: "Transfer", cash: "Cash", check: "Cheque / giro" };
export const LEAVE: Record<string, string> = { Annual: "Annual leave", Sick: "Sick leave", Personal: "Personal matters", Maternity: "Maternity leave", Unpaid: "Unpaid leave" };
export const CONDITION: Record<string, string> = { good: "Good", defect: "Damaged", partial: "Incomplete" };
export const WAREHOUSE: Record<string, string> = { warehouse: "Warehouse", workshop: "Workshop" };
export const EXECUTION: Record<string, string> = { supplier: "Vendor", internal_workshop: "Own workshop", combination: "Vendor and workshop" };
export const EXPENSE: Record<string, string> = { Transport: "Transport", Meal: "Meals", Accommodation: "Accommodation", Other: "Other" };
export const GENDER: Record<string, string> = { M: "Male", F: "Female", Other: "Other" };
export const MARITAL: Record<string, string> = { Single: "Single", Married: "Married", Divorced: "Divorced" };
export const MOVEMENT: Record<string, string> = { IN: "In", OUT: "Out", ADJUSTMENT: "Adjustment" };
/** Reasons the app wrote in earlier wording; anything else was typed by a person. */
export const MOVEMENT_REASON: Record<string, string> = { "Penerimaan barang": "Goods receipt", "Kirim ke pelanggan": "Ship to customer", "Delivery to customer": "Ship to customer" };
export const ACCOUNT: Record<string, string> = { Asset: "Asset", Liability: "Liability", Equity: "Equity", Revenue: "Income", Expense: "Expense" };
export const JOURNAL_SOURCE: Record<string, string> = { Invoice: "Invoice", Bill: "Vendor bill", Payment: "Payment", Reimbursement: "Reimbursement", PphRemit: "PPh remittance" };

export const word = (map: Record<string, string>, key: string | null | undefined) => (key ? map[key] ?? key : "");
