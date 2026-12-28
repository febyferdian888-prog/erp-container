"use client";

import { FileDown } from "lucide-react";
import { DataView, statusOf, type Column } from "@/components/data-view";
import { isPast } from "@/lib/due";
import { REMOVAL } from "@/lib/removal";

interface Quotation {
  id: string;
  number: string;
  customer: { name: string };
  quotationDate: string;
  expiryDate: string | null;
  status: string;
  version: number;
  totalAmount: string | number;
  salesPic: string | null;
  nextFollowUpAt: string | null;
  items: { partNumber: string | null; description: string }[];
}

const columns: Column<Quotation>[] = [
  { key: "number", label: "Number", value: (q) => q.number },
  { key: "customer", label: "Customer", value: (q) => q.customer.name, grow: true },
  { key: "date", label: "Date", kind: "date", value: (q) => q.quotationDate },
  { key: "expiry", label: "Valid until", kind: "date", value: (q) => q.expiryDate, muted: true, from: "lg" },
  { key: "pic", label: "Sales PIC", value: (q) => q.salesPic, muted: true, from: "xl" },
  { key: "followUp", label: "Follow up", kind: "date", value: (q) => q.nextFollowUpAt, muted: true, from: "xl" },
  { key: "total", label: "Value", kind: "money", value: (q) => q.totalAmount, sum: true },
];

const late = (q: Quotation) => q.status === "sent" && isPast(q.nextFollowUpAt);

export default function QuotationsPage() {
  return (
    <DataView<Quotation>
      title="Quotations"
      noun="quotations"
      url="/api/quotations"
      columns={columns}
      href={(q) => `/sales/quotations/${q.id}`}
      search={(q) => [q.number, q.customer.name, q.salesPic, ...q.items.flatMap((i) => [i.partNumber, i.description])]}
      searchHint="Search number, customer, or item"
      status={statusOf("Quotation")}
      date={{ label: "Quotation date", of: (q) => q.quotationDate }}
      filters={[{ label: "Follow-up", options: [{ key: "telat-follow-up", label: "Past the follow-up date", test: late }] }]}
      groups={[
        { key: "pelanggan", label: "Customer", of: (q) => q.customer.name },
        { key: "pic", label: "Sales PIC", of: (q) => q.salesPic ?? "" },
      ]}
      create={{ label: "New quotation", href: "/sales/quotations/new", area: ["sales"] }}
      actions={(q) => [{ label: "Download PDF", icon: FileDown, href: `/api/quotations/${q.id}/pdf`, external: true }]}
      remove={REMOVAL.Quotation}
      empty="Create the first quotation, or start from a customer RFQ so the items are filled in."
    />
  );
}
