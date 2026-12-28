"use client";

import Link from "next/link";
import { FileSpreadsheet } from "lucide-react";
import { DataView, type Column, type StatusSource } from "@/components/data-view";
import { Button } from "@/components/ui/button";
import { isPast } from "@/lib/due";
import { counted, rupiahShort } from "@/lib/format";
import { REMOVAL } from "@/lib/removal";

interface Bill {
  id: string;
  billNumber: string;
  vendorInvoiceNumber: string | null;
  billDate: string;
  dueDate: string | null;
  status: string;
  grandTotal: string;
  paidAmount: string;
  supplier: { name: string; code: string };
  purchaseOrder: { poNumber: string } | null;
  items: { description: string }[];
}

const balance = (b: Bill) => (b.status === "cancelled" ? 0 : Math.max(0, Number(b.grandTotal) - Number(b.paidAmount)));

const status: StatusSource<Bill> = {
  of: (b) => {
    if (b.status === "draft" || b.status === "cancelled") return b.status;
    if (balance(b) <= 0.5) return "paid";
    if (isPast(b.dueDate)) return "overdue";
    return Number(b.paidAmount) > 0.5 ? "partial_paid" : "received";
  },
  options: [
    { key: "draft", label: "Draft", tone: "neutral" },
    { key: "received", label: "Unpaid", tone: "info" },
    { key: "partial_paid", label: "Partially paid", tone: "warning" },
    { key: "overdue", label: "Overdue", tone: "danger" },
    { key: "paid", label: "Paid", tone: "success" },
    { key: "cancelled", label: "Cancelled", tone: "danger" },
  ],
};

const columns: Column<Bill>[] = [
  { key: "number", label: "Number", value: (b) => b.billNumber },
  { key: "vendor", label: "Vendor", value: (b) => b.supplier.name, grow: true },
  { key: "vendorNumber", label: "Vendor invoice no.", value: (b) => b.vendorInvoiceNumber, from: "lg" },
  { key: "po", label: "PO", value: (b) => b.purchaseOrder?.poNumber, muted: true, from: "xl" },
  { key: "date", label: "Date", kind: "date", value: (b) => b.billDate },
  { key: "due", label: "Due date", kind: "date", value: (b) => b.dueDate },
  { key: "total", label: "Total", kind: "money", value: (b) => b.grandTotal, sum: true },
  { key: "balance", label: "Balance", kind: "money", value: balance, sum: true },
];

export default function BillsPage() {
  return (
    <DataView<Bill>
      title="Vendor bills"
      noun="vendor bills"
      url="/api/bills"
      columns={columns}
      href={(b) => `/supply-chain/bills/${b.id}`}
      search={(b) => [b.billNumber, b.vendorInvoiceNumber, b.supplier.name, b.purchaseOrder?.poNumber, ...b.items.map((i) => i.description)]}
      searchHint="Search number, vendor, PO, or item"
      status={status}
      date={{ label: "Bill date", of: (b) => b.billDate }}
      groups={[{ key: "vendor", label: "Vendor", of: (b) => b.supplier.name }]}
      kpis={(rows) => {
        const overdue = rows.filter((b) => status.of(b) === "overdue");
        const open = rows.filter((b) => b.status !== "draft" && balance(b) > 0.5);
        return [
          { label: "Unpaid", value: rupiahShort(open.reduce((sum, b) => sum + balance(b), 0)), hint: `${counted(open.length, "bill")}` },
          { label: "Overdue", value: rupiahShort(overdue.reduce((sum, b) => sum + balance(b), 0)), hint: `${counted(overdue.length, "bill")}`, filter: "overdue" },
          { label: "Draft, not in the journals", value: String(rows.filter((b) => b.status === "draft").length), hint: "bills", filter: "draft" },
        ];
      }}
      create={{ label: "New bill", href: "/supply-chain/bills/new", area: ["finance", "purchasing"] }}
      tools={<Button asChild variant="ghost"><Link href="/supply-chain/import" title="Import purchase summary from Excel"><FileSpreadsheet size={16} aria-hidden="true" /><span className="max-xl:sr-only">Import summary</span></Link></Button>}
      remove={REMOVAL.Bill}
      empty="Record vendor bills here, or import a purchase summary from Excel in one go."
    />
  );
}
