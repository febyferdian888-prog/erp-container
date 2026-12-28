"use client";

import Link from "next/link";
import type { Column } from "@/components/data-view/types";
import { ReportTable } from "@/components/report-table";
import { Stat, Stats } from "@/components/stat";
import { counted, bulan, nominal, rupiahShort, tanggal } from "@/lib/format";
import type { CustomerWithheld, Report, TaxMonth, VendorWithheld } from "./types";

const net = (n: number) => (n < 0 ? <>{nominal(-n)}<small className="under">Overpaid</small></> : nominal(n));

const MONTHS: Column<TaxMonth>[] = [
  { key: "bulan", label: "Month", value: (m) => m.month, show: (m) => <span className="whitespace-nowrap">{bulan(`${m.month}-01`)}</span> },
  { key: "jual", label: "Sales tax base", kind: "money", value: (m) => m.salesBase, sum: true },
  { key: "keluaran", label: "Output PPN", kind: "money", value: (m) => m.output, sum: true },
  { key: "beli", label: "Purchase tax base", kind: "money", value: (m) => m.purchaseBase, sum: true },
  { key: "masukan", label: "Input PPN", kind: "money", value: (m) => m.input, sum: true },
  { key: "setor", label: "Payable", kind: "money", value: (m) => m.net, show: (m) => net(m.net), sum: true },
];

export const Ppn = ({ of }: { of: Report }) => (
  <ReportTable
    title="PPN summary by month"
    note="From issued invoices and vendor bills. This is a working summary, not a substitute for the monthly PPN return (SPT Masa) and tax invoices."
    columns={MONTHS}
    rows={of.ppn}
    keyOf={(m) => m.month}
    empty="No invoices or vendor bills in this period."
  />
);

const FROM_CUSTOMERS: Column<CustomerWithheld>[] = [
  { key: "nomor", label: "Invoice", value: (r) => r.number, show: (r) => <Link className="link" href={`/finance/invoices/${r.id}`}>{r.number}</Link> },
  { key: "tanggal", label: "Date", kind: "date", value: (r) => r.date },
  { key: "nama", label: "Customer", value: (r) => r.party },
  { key: "bukti", label: "Withholding slip", value: (r) => r.proofNumber ?? "Not received yet", show: (r) => (r.proofNumber ? <>{r.proofNumber}{r.proofDate && <small className="under">{tanggal(r.proofDate)}</small>}</> : <span className="text-danger">Not received</span>) },
  { key: "dasar", label: "Tax base", kind: "money", value: (r) => r.base, sum: true },
  { key: "pph", label: "PPh 23", kind: "money", value: (r) => r.amount, sum: true },
];

const TO_VENDORS: Column<VendorWithheld>[] = [
  { key: "nomor", label: "Bill", value: (r) => r.number, show: (r) => <Link className="link" href={`/supply-chain/bills/${r.id}`}>{r.number}</Link> },
  { key: "tanggal", label: "Date", kind: "date", value: (r) => r.date },
  { key: "nama", label: "Vendor", value: (r) => r.party },
  { key: "bukti", label: "Withholding slip", value: (r) => r.proofNumber ?? "Not created" },
  { key: "setor", label: "Remittance", value: (r) => (r.remittedAt ? `Remitted ${tanggal(r.remittedAt)}` : `Due ${tanggal(r.dueDate)}`), show: (r) => (r.remittedAt ? `Remitted ${tanggal(r.remittedAt)}` : <span className={r.overdue ? "text-danger" : undefined}>{r.overdue ? "Late" : "Deadline"} {tanggal(r.dueDate)}</span>) },
  { key: "dasar", label: "Tax base", kind: "money", value: (r) => r.base, sum: true },
  { key: "pph", label: "PPh 23", kind: "money", value: (r) => r.amount, sum: true },
];

const add = (rows: { amount: number }[]) => rows.reduce((sum, r) => sum + r.amount, 0);

export function Pph({ of: { pph } }: { of: Report }) {
  const missing = pph.byCustomers.filter((r) => !r.proofNumber);
  const unpaid = pph.toVendors.filter((r) => !r.remittedAt);
  const late = unpaid.filter((r) => r.overdue).length;
  return (
    <>
      <Stats>
        <Stat label="Withheld by customers" value={rupiahShort(add(pph.byCustomers))} sub={`${counted(pph.byCustomers.length, "invoice")}, becomes a tax credit`} />
        <Stat label="Withholding slips not received" value={rupiahShort(add(missing))} sub={missing.length ? `${counted(missing.length, "invoice")}, ask the customer` : "All received"} tone={missing.length ? "danger" : undefined} />
        <Stat label="Withheld from vendors" value={rupiahShort(add(pph.toVendors))} sub={`${counted(pph.toVendors.length, "bill")}`} />
        <Stat label="Not remitted to the state yet" value={rupiahShort(add(unpaid))} sub={late ? `${late} past the deadline` : unpaid.length ? "None past the deadline" : "None"} tone={late ? "danger" : undefined} />
      </Stats>
      <ReportTable title="PPh 23 withheld by customers" note="Becomes a company tax credit once the withholding slip is received." columns={FROM_CUSTOMERS} rows={pph.byCustomers} keyOf={(r) => r.id} empty="No invoices with PPh 23 withheld in this period." />
      <ReportTable title="PPh 23 withheld from vendors" note="Due on the 10th of the following month, counted from the bill date. This is a working summary, not a substitute for e-Bupot or the monthly PPh return (SPT Masa)." columns={TO_VENDORS} rows={pph.toVendors} keyOf={(r) => r.id} empty="No vendor bills with PPh 23 withheld in this period." />
    </>
  );
}
