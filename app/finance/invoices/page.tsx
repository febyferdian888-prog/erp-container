"use client";

import { FileDown } from "lucide-react";
import { DataView, type Column, type StatusSource } from "@/components/data-view";
import { counted, rupiahShort } from "@/lib/format";
import { INVOICE_KIND, type InvoiceKind } from "@/lib/billing";
import { computeInvoiceMoney } from "@/lib/invoice-money";
import { REMOVAL } from "@/lib/removal";

interface Invoice {
  id: string;
  invoiceNumber: string;
  customer: { name: string };
  invoiceDate: string;
  dueDate: string | null;
  kind: InvoiceKind;
  status: string;
  grandTotal: number;
  paidAmount: number;
  pphAmount: number;
  ppnPercent?: number | string;
  taxInvoiceNumber?: string | null;
}

const money = (i: Invoice) => computeInvoiceMoney(i);
const live = (i: Invoice) => i.status !== "cancelled";
const balance = (i: Invoice) => (live(i) ? money(i).balanceDue : 0);
const noTaxNumber = (i: Invoice) => live(i) && i.status !== "draft" && Number(i.ppnPercent ?? 0) > 0 && !i.taxInvoiceNumber;

const status: StatusSource<Invoice> = {
  of: (i) => {
    const m = money(i);
    if (m.isCancelled) return "cancelled";
    if (i.status === "draft") return "draft";
    return m.isOverdue ? "overdue" : m.paymentState;
  },
  text: (i) => (status.of(i) === "overdue" ? `${counted(money(i).daysOverdue, "day")} late` : null),
  options: [
    { key: "draft", label: "Draft", tone: "neutral" },
    { key: "unpaid", label: "Unpaid", tone: "info" },
    { key: "partial", label: "Partially paid", tone: "warning" },
    { key: "overdue", label: "Overdue", tone: "danger" },
    { key: "paid", label: "Paid", tone: "success" },
    { key: "overpaid", label: "Overpayment", tone: "warning" },
    { key: "cancelled", label: "Cancelled", tone: "danger" },
  ],
};

const columns: Column<Invoice>[] = [
  { key: "number", label: "Number", value: (i) => i.invoiceNumber },
  { key: "customer", label: "Customer", value: (i) => i.customer.name, grow: true },
  { key: "date", label: "Date", kind: "date", value: (i) => i.invoiceDate },
  { key: "due", label: "Due date", kind: "date", value: (i) => i.dueDate },
  { key: "kind", label: "Type", value: (i) => INVOICE_KIND[i.kind], muted: true, from: "xl" },
  { key: "tax", label: "Tax invoice", value: (i) => i.taxInvoiceNumber || (noTaxNumber(i) ? "None yet" : ""), muted: true, from: "lg" },
  { key: "total", label: "Total", kind: "money", value: (i) => i.grandTotal, sum: true },
  { key: "balance", label: "Balance", kind: "money", value: balance, sum: true },
];

export default function InvoicesPage() {
  return (
    <DataView<Invoice>
      title="Invoices"
      noun="invoices"
      url="/api/invoices"
      columns={columns}
      href={(i) => `/finance/invoices/${i.id}`}
      search={(i) => [i.invoiceNumber, i.customer.name, i.taxInvoiceNumber]}
      searchHint="Search number, customer, or tax invoice"
      status={status}
      date={{ label: "Invoice date", of: (i) => i.invoiceDate }}
      filters={[{ label: "Tax invoice", options: [{ key: "tanpa-faktur", label: "No tax invoice number", test: noTaxNumber }] }]}
      groups={[{ key: "pelanggan", label: "Customer", of: (i) => i.customer.name }]}
      kpis={(rows) => {
        const overdue = rows.filter((i) => status.of(i) === "overdue");
        const missing = rows.filter(noTaxNumber);
        return [
          { label: "Not received yet", value: rupiahShort(rows.reduce((sum, i) => sum + balance(i), 0)), hint: counted(rows.filter((i) => balance(i) > 0).length, "invoice") },
          { label: "Overdue", value: rupiahShort(overdue.reduce((sum, i) => sum + balance(i), 0)), hint: counted(overdue.length, "invoice"), filter: "overdue" },
          { label: "No tax invoice number yet", value: String(missing.length), hint: "invoices with PPN", filter: "tanpa-faktur" },
        ];
      }}
      create={{ label: "New invoice", href: "/finance/invoices/new", area: ["sales", "finance"] }}
      actions={(i) => [{ label: "Download PDF", icon: FileDown, href: `/api/invoices/${i.id}/pdf`, external: true }]}
      remove={REMOVAL.Invoice}
      empty="Create invoices from Sales Orders that have been delivered, so the items, prices, and taxes are filled in for you."
    />
  );
}
