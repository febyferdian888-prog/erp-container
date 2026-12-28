export interface Amount {
  code: string;
  name: string;
  amount: number;
}

interface Withheld {
  id: string;
  number: string;
  date: string;
  party: string;
  base: number;
  amount: number;
  proofNumber: string | null;
  proofDate: string | null;
}

export interface VendorWithheld extends Withheld {
  remittedAt: string | null;
  dueDate: string;
  overdue: boolean;
}

export type CustomerWithheld = Withheld;

export interface LedgerRow {
  entryId: string;
  date: string;
  number: string;
  description: string | null;
  debit: number;
  credit: number;
  balance: number;
  sourceType: string | null;
  sourceId: string | null;
}

export interface TaxMonth {
  month: string;
  salesBase: number;
  output: number;
  purchaseBase: number;
  input: number;
  net: number;
}

export interface Report {
  years: number[];
  accounts: { code: string; name: string; type: string }[];
  incomeStatement: { revenue: Amount[]; expense: Amount[]; totalRevenue: number; totalExpense: number; netIncome: number };
  balanceSheet: { assets: Amount[]; liabilities: Amount[]; equity: Amount[]; earnings: number; totalAssets: number; totalLiabilities: number; totalEquity: number };
  trialBalance: { code: string; name: string; type: string; debit: number; credit: number }[];
  ledger: { code: string; name: string; opening: number; rows: LedgerRow[] } | null;
  ppn: TaxMonth[];
  pph: { byCustomers: CustomerWithheld[]; toVendors: VendorWithheld[] };
}

export interface ReportProps {
  of: Report;
  from: string;
  to: string;
}

/** The ledger of one account over the same period. */
export const ledgerOf = (code: string, from: string, to: string) => `/finance/reports?${new URLSearchParams({ tab: "buku-besar", dari: from, sampai: to, akun: code })}`;
