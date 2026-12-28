"use client";

import { useState } from "react";
import { CalendarClock, FileText, MessageSquareText, ShoppingCart, SlidersHorizontal } from "lucide-react";
import { DataView, type Column, type Kpi, type RowAction, type StatusSource } from "@/components/data-view";
import { useCanEdit } from "@/components/permissions";
import { askText } from "@/lib/dialog";
import { isPast } from "@/lib/due";
import { rupiah, rupiahShort, tanggal } from "@/lib/format";
import { change, useRecords } from "@/lib/records";
import { Forecast } from "./forecast";

interface Deal {
  id: string;
  stage: "rfq" | "draft" | "sent" | "won" | "lost";
  number: string;
  customerName: string;
  value: number | null;
  probability: number | null;
  salesPic: string | null;
  quotationDate: string | null;
  /** When an unanswered request wants its offer, or until when the offer holds. */
  dueDate: string | null;
  closeDate: string | null;
  followUpAt: string | null;
  reason: string | null;
}

const API = "/api/sales/pipeline";
const isOpen = (d: Deal) => d.stage === "rfq" || d.stage === "draft" || d.stage === "sent";
const isPriced = (d: Deal) => d.stage === "draft" || d.stage === "sent";
const expected = (d: Deal) => (isPriced(d) ? (d.value ?? 0) * ((d.probability ?? 50) / 100) : null);
const late = (d: Deal) => isPriced(d) && isPast(d.followUpAt);

const stages: StatusSource<Deal> = {
  of: (d) => d.stage,
  fixed: true,
  options: [
    { key: "rfq", label: "RFQ not quoted", tone: "neutral" },
    { key: "draft", label: "Quotation in preparation", tone: "warning" },
    { key: "sent", label: "Waiting for a decision", tone: "info" },
    { key: "won", label: "Won", tone: "success" },
    { key: "lost", label: "Lost", tone: "danger" },
  ],
};

const columns: Column<Deal>[] = [
  { key: "customer", label: "Customer", value: (d) => d.customerName, grow: true },
  { key: "number", label: "Number", value: (d) => d.number },
  { key: "pic", label: "Sales PIC", value: (d) => d.salesPic },
  { key: "follow", label: "Follow-up", kind: "date", value: (d) => d.followUpAt, show: (d) => <span className={late(d) ? "font-semibold text-danger" : undefined}>{tanggal(d.followUpAt)}</span> },
  { key: "close", label: "Expected decision", kind: "date", value: (d) => d.closeDate },
  { key: "chance", label: "Chance (%)", kind: "number", value: (d) => (isPriced(d) ? d.probability : null) },
  { key: "value", label: "Value", kind: "money", value: (d) => d.value, sum: true },
];

const figures = (rows: Deal[]): Kpi[] => {
  const open = rows.filter(isOpen);
  const sum = (of: (d: Deal) => number | null) => rupiahShort(open.reduce((total, d) => total + (of(d) ?? 0), 0));
  return [
    { label: "Open pipeline", value: String(open.length), hint: "RFQs and quotations not decided yet" },
    { label: "Open quotation value", value: sum((d) => d.value), hint: "Before PPN" },
    { label: "Expected to close", value: sum(expected), hint: "Value times the chance of winning" },
    { label: "Late follow-up", value: String(open.filter(late).length), hint: "The date has passed", filter: "telat" },
  ];
};

function Card(d: Deal) {
  return (
    <span className="deal">
      <span className="deal-name">{d.customerName}</span>
      <span className="text-ink-2">{d.number}</span>
      {d.value !== null && <span className="deal-money">{rupiah(d.value)}{isPriced(d) && <span className="font-medium text-ink-2">{d.probability ?? 50}%</span>}</span>}
      {d.stage === "rfq" && <span className="text-ink-2">{d.dueDate ? `Due ${tanggal(d.dueDate)}` : "No deadline"}</span>}
      {isPriced(d) && <span className="text-ink-2">{d.closeDate ? `Decision expected ${tanggal(d.closeDate)}` : `Valid until ${tanggal(d.dueDate)}`}</span>}
      {isPriced(d) && (
        <span className="deal-next" data-late={late(d) ? "" : undefined}>
          <CalendarClock aria-hidden="true" />
          {d.followUpAt ? `Follow-up ${tanggal(d.followUpAt)}${late(d) ? ", late" : ""}` : "No follow-up scheduled"}
        </span>
      )}
      {isPriced(d) && d.salesPic && <span className="text-ink-2">PIC {d.salesPic}</span>}
      {!isOpen(d) && <span className="text-ink-2">Quotation {tanggal(d.quotationDate)}</span>}
      {d.stage === "lost" && <span className="text-ink-2">{d.reason ? `Reason: ${d.reason}` : "No reason recorded yet"}</span>}
    </span>
  );
}

const noteLoss = async (d: Deal) => {
  const reason = await askText({
    title: `Why was ${d.number} lost?`,
    text: d.reason ? `Previous note: ${d.reason}` : undefined,
    input: { label: "Reason", placeholder: "Competitor was 8% cheaper" },
    confirm: "Save reason",
  });
  if (reason !== null) await change(`${API}/${d.id}`, "PATCH", { winLossReason: reason }, `Reason for ${d.number} saved`);
};

export default function PipelinePage() {
  const mayEdit = useCanEdit(["sales"]);
  const { data } = useRecords<Deal[]>(API);
  const [editing, setEditing] = useState<Deal | null>(null);

  const actions = (d: Deal): RowAction[] => {
    if (!mayEdit) return [];
    if (d.stage === "rfq") return [{ label: "Create quotation", icon: FileText, href: `/sales/quotations/new?rfqId=${d.id}` }];
    if (d.stage === "lost") return [{ label: d.reason ? "Edit reason" : "Record reason", icon: MessageSquareText, onSelect: () => void noteLoss(d) }];
    if (d.stage === "won") return [];
    return [
      { label: "Set chance and follow-up", icon: SlidersHorizontal, onSelect: () => setEditing(d) },
      ...(d.stage === "sent" ? [{ label: "Create Sales Order", icon: ShoppingCart, href: `/sales/orders/new?quotationId=${d.id}` }] : []),
    ];
  };

  return (
    <>
      <DataView<Deal>
        title="Pipeline"
        noun="opportunities"
        url={API}
        columns={columns}
        href={(d) => (d.stage === "rfq" ? `/sales/rfq/${d.id}` : `/sales/quotations/${d.id}`)}
        search={(d) => [d.customerName, d.number, d.salesPic]}
        searchHint="Search customer, number, or PIC"
        status={stages}
        filters={[{ label: "Follow-up", options: [
          { key: "telat", label: "Late", test: late },
          { key: "tanpa-jadwal", label: "Not scheduled", test: (d) => isPriced(d) && !d.followUpAt },
        ] }]}
        groups={[
          { key: "pelanggan", label: "Customer", of: (d) => d.customerName },
          { key: "pic", label: "Sales PIC", of: (d) => d.salesPic ?? "" },
        ]}
        board="first"
        card={Card}
        kpis={figures}
        create={{ label: "New quotation", href: "/sales/quotations/new", area: ["sales"] }}
        actions={actions}
        empty="Customer RFQs and undecided quotations appear here, along with quotations won or lost in the last 90 days."
      />
      {editing && <Forecast of={editing} people={[...new Set((data ?? []).map((d) => d.salesPic).filter((p): p is string => !!p))]} onClose={() => setEditing(null)} />}
    </>
  );
}
