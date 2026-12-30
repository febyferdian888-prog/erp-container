"use client";

import { DataView, statusOf, type Column } from "@/components/data-view";
import { REMOVAL } from "@/lib/removal";
import { counted } from "@/lib/format";

interface PriceInquiry {
  id: string;
  number: string;
  title: string;
  inquiryDate: string;
  neededDate: string | null;
  status: string;
  soNumber: string | null;
  rfqNumber: string | null;
  vendorCount: number;
  itemCount: number;
  quotedCount: number;
  awardedCount: number;
  poCount: number;
}

const columns: Column<PriceInquiry>[] = [
  { key: "number", label: "Number", value: (r) => r.number },
  { key: "title", label: "Requirement", value: (r) => r.title, grow: true },
  { key: "so", label: "For", value: (r) => r.soNumber ?? r.rfqNumber, from: "lg" },
  { key: "date", label: "Date", kind: "date", value: (r) => r.inquiryDate },
  { key: "needed", label: "Needed by", kind: "date", value: (r) => r.neededDate, muted: true, from: "lg" },
  { key: "items", label: "Item", kind: "number", value: (r) => r.itemCount },
  { key: "quotes", label: "Quotes received", kind: "number", value: (r) => r.quotedCount, show: (r) => `${r.quotedCount} of ${counted(r.vendorCount, "vendor")}` },
];

export default function PriceInquiriesPage() {
  return (
    <DataView<PriceInquiry>
      title="Price comparison"
      noun="price inquiries"
      url="/api/price-inquiries"
      columns={columns}
      href={(r) => `/supply-chain/price-inquiries/${r.id}`}
      search={(r) => [r.number, r.title, r.soNumber, r.rfqNumber]}
      searchHint="Search number, requirement, or SO"
      status={statusOf("PriceInquiry")}
      date={{ label: "Request date", of: (r) => r.inquiryDate }}
      create={{ label: "New price inquiry", href: "/supply-chain/price-inquiries/new", area: ["purchasing"] }}
      remove={REMOVAL.PriceInquiry}
      empty="Send a list of items to several vendors, record the prices they return, then choose the best for each item."
    />
  );
}
