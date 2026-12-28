"use client";

import Link from "next/link";
import { LinkList, type Destination } from "@/components/link-list";
import { usePermissions } from "@/components/permissions";
import { TableSkeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { WorkPage } from "@/components/work";
import { jumlah, nominal } from "@/lib/format";
import { can, pageAllowed, type Area } from "@/lib/rbac-shared";
import { useRecords } from "@/lib/records";
import { statusInfo } from "@/lib/status";

interface Overview {
  sales: { quotationsCount: number; quotationsValue: number; salesOrdersCount: number; salesOrdersValue: number; invoicesCount: number; invoicesTotal: number; invoicesOutstanding: number };
  procurement: { poCount: number; poValue: number; billsCount: number; billsTotal: number; billsOutstanding: number };
  projects: { total: number; byStatus: Record<string, number>; budgetTotal: number };
  hr: { activeEmployees: number; pendingLeaves: number; pendingReimbursementsCount: number; pendingReimbursementsValue: number };
}

interface Report extends Destination {
  /** Stricter than the page itself: some tabs hold figures only finance may see. */
  area?: Area[];
}

interface Figure {
  label: string;
  href?: string;
  count?: number;
  value?: number;
}

const SALES: Report[] = [
  { href: "/reports/sales", name: "From RFQ to paid", text: "Number and value at each stage, and orders not yet delivered or invoiced." },
  { href: "/reports/sales?tab=piutang", name: "Receivables aging", text: "Invoices not paid by customers, by how late they are.", area: ["finance"] },
  { href: "/reports/sales?tab=margin", name: "Margin", text: "Difference between selling and purchase price for each Sales Order.", area: ["finance"] },
];

const PURCHASES: Report[] = [
  { href: "/reports/sales?tab=utang", name: "Payables aging", text: "Unpaid vendor bills, by how late they are.", area: ["finance"] },
  { href: "/supply-chain/price-history", name: "Purchase price history", text: "Prices each vendor has given for an item." },
];

const FINANCE: Report[] = [
  { href: "/finance/reports", name: "Profit and loss", text: "Income, expenses, and profit in one period." },
  { href: "/finance/reports?tab=neraca", name: "Balance sheet", text: "Assets, liabilities, and equity on one date." },
  { href: "/finance/reports?tab=neraca-saldo", name: "Trial balance", text: "Total debit and credit of every account." },
  { href: "/finance/reports?tab=buku-besar", name: "General ledger", text: "All journals in one account, with a running balance." },
  { href: "/finance/reports?tab=ppn", name: "PPN", text: "Output and input PPN, for the monthly PPN return (SPT Masa)." },
  { href: "/finance/reports?tab=pph", name: "PPh", text: "PPh withheld by customers and PPh we withhold from vendors." },
  { href: "/finance/cash-projection", name: "Cash projection", text: "Expected cash in and out for the next 13 weeks." },
];

export default function ReportsPage() {
  const { me } = usePermissions();
  const sees = (areas: Area[]) => !!me && can(me.perms, areas, "view");
  const { data, error, reload } = useRecords<Overview>(sees(["reports"]) ? "/api/reports/dashboard" : null);
  const open = (reports: Report[]) => reports.filter((r) => !!me && pageAllowed(r.href.split("?")[0], me.perms) && (!r.area || can(me.perms, r.area, "view")));
  const beside = sees(["finance"]) || sees(["operational"]) || sees(["hr"]);

  const figures = (head: string, rows: (from: Overview) => Figure[]) => (
    data ? <Figures head={head} rows={rows(data)} /> : error ? <ErrorState text={error} onRetry={reload} /> : sees(["reports"]) && <TableSkeleton rows={3} cols={3} />
  );

  const main = (
    <div>
      <LinkList title="Sales" note="Quotations and Sales Orders before PPN, invoices including PPN." items={open(SALES)}>
        {figures("Document", ({ sales: s }) => [
          { label: "Quotations sent", href: "/sales/quotations", count: s.quotationsCount, value: s.quotationsValue },
          { label: "Sales Orders", href: "/sales/orders", count: s.salesOrdersCount, value: s.salesOrdersValue },
          { label: "Invoices issued", href: "/finance/invoices", count: s.invoicesCount, value: s.invoicesTotal },
          { label: "Unpaid by customers", href: "/finance/collections", value: s.invoicesOutstanding },
        ])}
      </LinkList>
      {sees(["purchasing", "finance"]) && (
        <LinkList title="Purchasing" note="Purchase Orders before PPN, vendor bills including PPN." items={open(PURCHASES)}>
          {figures("Document", ({ procurement: p }) => [
            { label: "Purchase Order", href: "/supply-chain/purchase-orders", count: p.poCount, value: p.poValue },
            { label: "Vendor bills", href: "/supply-chain/bills", count: p.billsCount, value: p.billsTotal },
            { label: "Unpaid to vendors", href: "/supply-chain/bills", value: p.billsOutstanding },
          ])}
        </LinkList>
      )}
    </div>
  );

  return (
    <WorkPage title="Reports" sub="Figures come from every recorded document except cancelled ones." size={beside ? undefined : "narrow"}>
      {!beside ? main : (
        <div className="duo">
          {main}
          <div>
            {sees(["finance"]) && <LinkList title="Finance" note="Built from posted journals." items={open(FINANCE)} />}
            {sees(["operational"]) && (
              <LinkList title="Projects" items={[{ href: "/operational/projects", name: "Project list", text: "Progress, budget, and cost of each project." }]}>
                {figures("Status", ({ projects: p }) => [
                  ...Object.entries(p.byStatus).map(([status, count]) => ({ label: statusInfo("Project", status).label, count })),
                  { label: "All projects", count: p.total, value: p.budgetTotal },
                ])}
              </LinkList>
            )}
            {sees(["hr"]) && (
              <LinkList title="HR" items={[{ href: "/hr", name: "HR workspace", text: "Leave requests and reimbursements awaiting a decision." }]}>
                {figures("Data", ({ hr }) => [
                  { label: "Active employees", href: "/hr/employees", count: hr.activeEmployees },
                  { label: "Pending leave", href: "/hr/leaves", count: hr.pendingLeaves },
                  { label: "Pending reimbursements", href: "/hr/reimbursements", count: hr.pendingReimbursementsCount, value: hr.pendingReimbursementsValue },
                ])}
              </LinkList>
            )}
          </div>
        </div>
      )}
    </WorkPage>
  );
}

function Figures({ head, rows }: { head: string; rows: Figure[] }) {
  const { me } = usePermissions();
  const valued = rows.some((r) => r.value !== undefined);
  return (
    <div className="lines-wrap flush">
      <table className="lines lines-read lines-keep">
        <thead><tr><th scope="col">{head}</th><th scope="col" className="num">Count</th>{valued && <th scope="col" className="num">Value (Rp)</th>}</tr></thead>
        <tbody>
          {rows.map(({ label, href, count, value }) => (
            <tr key={label}>
              <td><div className="cell">{href && me && pageAllowed(href, me.perms) ? <Link href={href} className="link">{label}</Link> : label}</div></td>
              <td className="num"><div className="cell">{count !== undefined && jumlah(count)}</div></td>
              {valued && <td className="num"><div className="cell strong">{value !== undefined && nominal(value)}</div></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
