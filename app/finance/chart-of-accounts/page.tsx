"use client";

import { DataView, activeStatus, pick, type Column } from "@/components/data-view";
import { ACCOUNT, word } from "@/lib/labels";
import { REMOVAL } from "@/lib/removal";

interface Account {
  id: string;
  accountCode: string;
  accountName: string;
  accountType: string;
  isActive: boolean;
}

const kinds = Object.keys(ACCOUNT);

const columns: Column<Account>[] = [
  { key: "code", label: "Code", value: (a) => a.accountCode },
  { key: "name", label: "Account name", value: (a) => a.accountName, grow: true },
  { key: "type", label: "Type", value: (a) => word(ACCOUNT, a.accountType) },
];

export default function ChartOfAccountsPage() {
  return (
    <DataView<Account>
      title="Chart of accounts"
      noun="accounts"
      url="/api/chart-of-accounts"
      columns={columns}
      href={(a) => `/finance/chart-of-accounts/${a.id}`}
      search={(a) => [a.accountCode, a.accountName, word(ACCOUNT, a.accountType)]}
      searchHint="Search account code or name"
      status={activeStatus()}
      filters={[{ label: "Account type", options: pick(ACCOUNT, (a) => a.accountType) }]}
      groups={[{ key: "jenis", label: "Account type", of: (a) => word(ACCOUNT, a.accountType), rank: (a) => kinds.indexOf(a.accountType) }]}
      board={false}
      create={{ label: "New account", href: "/finance/chart-of-accounts/new", area: ["finance"] }}
      remove={REMOVAL.Account}
      empty="Standard accounts are created when the first journal is recorded. Add others if your reports need them."
    />
  );
}
