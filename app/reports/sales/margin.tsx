"use client";

import Link from "next/link";
import type { Column } from "@/components/data-view/types";
import { ReportTable } from "@/components/report-table";
import { Stat, Stats } from "@/components/stat";
import { Skeleton } from "@/components/ui/skeleton";
import { joined } from "@/components/work";
import { counted, jumlah, nominal, rupiah, rupiahShort } from "@/lib/format";
import { useRecords } from "@/lib/records";

interface Row {
  id: string;
  soNumber: string;
  poNumber: string;
  customer: string;
  revenue: number;
  cost: number | null;
  margin: number | null;
  marginPct: number | null;
  costActual: number;
  costCommitted: number;
  costDraftOnly: number;
  costIsAllocated: boolean;
}

export interface MarginData {
  rows: Row[];
  coveredCount: number;
  totalCount: number;
  coveredRevenue: number;
  coveredCost: number;
  draftOnlyCount: number;
  allocatedCount: number;
}

interface Trace {
  items: {
    lineNumber: number;
    partNumber: string | null;
    description: string;
    qty: number;
    sellPrice: number;
    avgBuyPrice: number | null;
    marginPerUnit: number | null;
    marginPct: number | null;
    purchases: { billNumber: string; supplierName: string; quantity: number; unitPrice: number }[];
  }[];
}

const percent = (n: number) => `${jumlah(Math.round(n * 10) / 10)}%`;

function basis(r: Row) {
  if (r.cost === null) return r.costDraftOnly > 0 ? "PO still in Draft, not counted" : "No PO or bill yet";
  return joined(r.costCommitted === 0 ? "From vendor bills" : r.costActual === 0 ? "From POs, not billed yet" : "Partly not billed by vendors", r.costIsAllocated && "split from a combined PO");
}

const COLUMNS: Column<Row>[] = [
  { key: "so", label: "Sales Order", value: (r) => r.soNumber, show: (r) => <><Link className="link" href={`/sales/orders/${r.id}`}>{r.soNumber}</Link>{r.poNumber && <small className="under">{/^PO/i.test(r.poNumber) ? "" : "PO "}{r.poNumber}</small>}</> },
  { key: "pelanggan", label: "Customer", value: (r) => r.customer },
  { key: "jual", label: "Selling price", kind: "money", value: (r) => r.revenue },
  { key: "beli", label: "Purchase cost", kind: "money", value: (r) => r.cost, show: (r) => <>{r.cost !== null && nominal(r.cost)}<small className="under">{basis(r)}</small></> },
  { key: "margin", label: "Margin", kind: "money", value: (r) => r.margin },
  { key: "persen", label: "Margin (%)", kind: "number", value: (r) => (r.marginPct === null ? null : Math.round(r.marginPct * 10) / 10) },
];

export function Margin({ of }: { of: MarginData }) {
  const margin = of.coveredRevenue - of.coveredCost;
  return (
    <>
      <Stats>
        <Stat label="Margin" value={of.coveredCount ? rupiahShort(margin) : "None yet"} sub={of.coveredRevenue > 0 ? `${percent((margin / of.coveredRevenue) * 100)} of sales of ${rupiahShort(of.coveredRevenue)}` : undefined} tone={margin < 0 ? "danger" : undefined} />
        <Stat label="Purchase cost" value={rupiahShort(of.coveredCost)} sub="Vendor bills and POs already sent" />
        <Stat label="Sales Orders with a cost" value={`${of.coveredCount} of ${of.totalCount}`} sub={of.coveredCount < of.totalCount ? "The rest are shown without a margin" : "All of them have a cost"} />
      </Stats>
      <ReportTable
        title="Margin by Sales Order"
        note="Before PPN. Open a row to compare the purchase and selling price of each item."
        columns={COLUMNS}
        rows={of.rows}
        keyOf={(r) => r.id}
        empty="No confirmed Sales Orders yet."
        open={(r) => <Goods id={r.id} />}
      />
      <section className="panel" aria-labelledby="how">
        <div className="panel-head"><h2 id="how" className="panel-title">How the margin is calculated</h2></div>
        <div className="panel-body">
          <ul className="points">
            <li>The margin is the Sales Order selling price less its vendor bills. Where no bill exists yet, the value of Purchase Orders already sent to vendors is used.</li>
            <li>Sales Orders without a cost are shown without a margin, so they do not look like pure profit. Fill in the Sales Order column on the PO or vendor bill so the cost is counted.</li>
            {of.draftOnlyCount > 0 && <li>{counted(of.draftOnlyCount, "Sales Order")} with only Draft POs. Those POs have not been sent to a vendor, so they are not counted as a cost.</li>}
            {of.allocatedCount > 0 && <li>{counted(of.allocatedCount, "Sales Order")} sharing one combined PO. The cost is split by selling value, so the figures are estimates.</li>}
          </ul>
        </div>
      </section>
    </>
  );
}

function Goods({ id }: { id: string }) {
  const { data, error, reload } = useRecords<Trace>(`/api/reports/sales/${id}/item-trace`);
  if (!data) return error ? <p className="behind" role="alert">{error} <button type="button" className="link" onClick={reload}>Reload</button></p> : <div className="behind grid gap-2" role="status" aria-label="Loading items"><Skeleton className="h-4 w-80 max-w-full" /><Skeleton className="h-4 w-64 max-w-full" /></div>;
  return (
    <ul className="behind behind-goods">
      {data.items.map((i) => (
        <li key={i.lineNumber}>
          <span>
            {i.partNumber && <span className="code">{i.partNumber}</span>}{i.description}
            <small className="under">{i.purchases.length ? i.purchases.map((p) => `${p.supplierName}, ${p.billNumber}, ${jumlah(p.quantity)} x ${rupiah(p.unitPrice)}`).join("; ") : "No purchases match this item yet"}</small>
          </span>
          <span>{jumlah(i.qty)} x {rupiah(i.sellPrice)}<small className="under">{i.avgBuyPrice === null ? "No purchase price yet" : `Average purchase price ${rupiah(Math.round(i.avgBuyPrice))}`}</small></span>
          <span className="num">{i.marginPerUnit === null || i.marginPct === null ? "" : <><span className={i.marginPerUnit < 0 ? "text-danger" : undefined}>{rupiah(Math.round(i.marginPerUnit))}</span><small className="under">{percent(i.marginPct)} per unit</small></>}</span>
        </li>
      ))}
    </ul>
  );
}
