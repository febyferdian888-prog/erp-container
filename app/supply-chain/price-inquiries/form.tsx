"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Ban, X } from "lucide-react";
import { useCanView } from "@/components/permissions";
import { OrderPicker, SupplierPicker } from "@/components/pickers";
import { Field, Lines, Loaded, RecordPage, Section, Value, type LineColumn } from "@/components/record";
import { LineText, lineTrouble, newGoods, quantityColumn, renames, times, unitColumn, type Goods } from "@/components/record/goods";
import { bookOf, PartField, type Part } from "@/components/record/part-field";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Badge } from "@/components/ui/status-badge";
import { ask } from "@/lib/dialog";
import { counted, isoDate, jumlah, nominal, rupiah, tanggal } from "@/lib/format";
import { normPart } from "@/lib/part-match";
import type { VendorPrice } from "@/lib/price-history";
import { request, useChoices, useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import type { CoverageItem } from "@/lib/so-procurement";
import { toast } from "@/lib/toast";
import { useRecordForm } from "@/lib/use-record-form";

interface Inquiry {
  id: string;
  companyId: string;
  number: string;
  title: string;
  inquiryDate: string;
  neededDate: string | null;
  soId: string | null;
  salesOrder: { soNumber: string } | null;
  rfq: { id: string; number: string } | null;
  purchaseRequest: { id: string; requestNumber: string } | null;
  status: string;
  notes: string | null;
  vendors: { supplierId: string; supplier: { name: string } }[];
  items: {
    id: string;
    soItemId: string | null;
    soNumber: string | null;
    partNumber: string | null;
    description: string;
    quantity: number;
    unit: string | null;
    awardedSupplierId: string | null;
    poId: string | null;
    poNumber: string | null;
    quotes: Record<string, { unitPrice: number; leadTimeDays: number | null; notes: string | null }>;
  }[];
}

interface Quote {
  /** 0 while the vendor has not answered. */
  price: number;
  lead: string;
  notes: string | null;
}

interface Line extends Goods {
  id?: string;
  soItemId: string | null;
  soNumber: string | null;
  awarded: string;
  poId: string | null;
  poNumber: string | null;
  quotes: Record<string, Quote>;
}

interface Vendor {
  id: string;
  name: string;
}

interface Need {
  soNumber: string;
  customer: { name: string };
  items: CoverageItem[];
}

const blank = (): Line => ({ ...newGoods, soItemId: null, soNumber: null, awarded: "", poId: null, poNumber: null, quotes: {} });
const priceFrom = (line: Line, vendor: string) => line.quotes[vendor]?.price ?? 0;
const offersOf = (line: Line, vendors: Vendor[]) => vendors.map((v) => priceFrom(line, v.id)).filter((p) => p > 0);
const lowestOf = (line: Line, vendors: Vendor[]) => Math.min(...offersOf(line, vendors));
const above = (price: number, low: number) => `+${jumlah(Math.round(((price - low) / low) * 100))}%`;

/** Where the cheapest offer sits against the price kept on the product. */
function against(low: number, standard: number) {
  const gap = Math.round(((low - standard) / standard) * 100);
  return gap ? `${jumlah(Math.abs(gap))}% ${gap < 0 ? "below it" : "above it"}` : "equal to it";
}

export function PriceInquiryForm({ id }: { id?: string }) {
  const record = useRecords<Inquiry>(id ? `/api/price-inquiries/${id}` : null);
  return <Loaded of={[record]}>{() => <Sheet record={record.data} />}</Loaded>;
}

function Sheet({ record }: { record?: Inquiry }) {
  const seesSales = useCanView(["sales"]);
  const products = useChoices<Part>("/api/products");
  const [order, setOrder] = useState(record?.salesOrder?.soNumber ?? "");
  const form = useRecordForm({
    api: "/api/price-inquiries",
    list: "/supply-chain/price-inquiries",
    noun: "Price inquiry",
    record,
    make: (r) => ({
      title: r?.title ?? "",
      inquiryDate: isoDate(r?.inquiryDate ?? new Date()),
      neededDate: r?.neededDate ? isoDate(r.neededDate) : "",
      soId: r?.soId ?? "",
      notes: r?.notes ?? "",
      vendors: (r?.vendors ?? []).map((v): Vendor => ({ id: v.supplierId, name: v.supplier.name })),
      lines: r?.items.length
        ? r.items.map((i): Line => ({
            id: i.id, soItemId: i.soItemId, soNumber: i.soNumber, partNumber: i.partNumber ?? "", description: i.description, quantity: i.quantity, unit: i.unit ?? "", awarded: i.awardedSupplierId ?? "", poId: i.poId, poNumber: i.poNumber,
            quotes: Object.fromEntries(Object.entries(i.quotes).map(([vendor, q]) => [vendor, { price: q.unitPrice, lead: q.leadTimeDays === null ? "" : String(q.leadTimeDays), notes: q.notes }])),
          }))
        : [blank()],
    }),
    body: ({ vendors, lines, ...d }) => ({
      ...d,
      neededDate: d.neededDate || null,
      soId: d.soId || null,
      vendorIds: vendors.map((v) => v.id),
      items: lines.map((l) => ({
        id: l.id, soItemId: l.soItemId, partNumber: l.partNumber, description: l.description, quantity: l.quantity, unit: l.unit,
        awardedSupplierId: l.awarded || null,
        quotes: Object.fromEntries(vendors.map(({ id }) => {
          const q = l.quotes[id];
          return [id, q?.price ? { unitPrice: q.price, leadTimeDays: q.lead ? Number(q.lead) : null, notes: q.notes } : null];
        })),
      })),
    }),
    check: (d) => lineTrouble(d.lines),
  });
  const { draft, set, setError, bind, act, step, busy } = form;
  const { vendors, lines } = draft;
  const status = record?.status ?? "draft";
  const bought = useBought(lines.map((l) => l.partNumber.trim()));
  const parts = products.data && bookOf(products.data).parts;

  const pull = async (soId: string) => {
    try {
      const [need] = await request<Need[]>(`/api/sales-orders/needs?ids=${soId}`);
      if (!need) return;
      const open = need.items.filter((i) => i.outstandingQty > 0);
      const have = new Set(lines.map((l) => l.soItemId));
      const fresh = (open.length ? open : need.items).filter((i) => !have.has(i.id));
      if (!fresh.length) toast.info(`All items of ${need.soNumber} are already on this list.`);
      set((d) => ({
        title: d.title || `Prices for ${need.soNumber} (${need.customer.name})`,
        lines: [
          ...d.lines.filter((l) => l.id || l.description.trim()),
          ...fresh.map((i): Line => ({ ...blank(), soItemId: i.id, soNumber: need.soNumber, partNumber: i.partNumber ?? "", description: i.description, unit: i.unit ?? "pcs", quantity: i.outstandingQty || i.quantity })),
        ],
      }));
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  const release = async (v: Vendor) => {
    const priced = lines.filter((l) => priceFrom(l, v.id) > 0).length;
    if (priced && !(await ask({ title: `Remove ${v.name}?`, text: `Its prices for ${counted(priced, "item")} are deleted when the document is saved.`, confirm: "Remove vendor", tone: "danger" }))) return;
    set((d) => ({ vendors: d.vendors.filter((x) => x.id !== v.id), lines: d.lines.map((l) => (l.awarded === v.id ? { ...l, awarded: "" } : l)) }));
  };

  const award = (winner: (line: Line) => string) => set((d) => ({ lines: d.lines.map((l) => (l.poId ? l : { ...l, awarded: winner(l) || l.awarded })) }));

  const ready = lines.filter((l) => l.awarded && !l.poId);
  const makeOrders = async () => {
    const winners = vendors.map((v) => ({ name: v.name, count: ready.filter((l) => l.awarded === v.id).length })).filter((v) => v.count);
    const yes = await ask({
      title: `Create ${counted(winners.length, "draft PO")}?`,
      text: `One PO for each chosen vendor: ${winners.map((v) => `${v.name} (${counted(v.count, "item")})`).join(", ")}. Prices are copied, and the items can no longer be changed here.`,
      confirm: `Create ${counted(winners.length, "PO")}`,
    });
    if (yes) step<{ purchaseOrders: { poNumber: string }[] }>(`/api/price-inquiries/${record?.id}/award`, {}, (made) => `Draft POs created: ${made.purchaseOrders.map((p) => p.poNumber).join(", ")}`);
  };

  const quantity = quantityColumn<Line>();
  const unit = unitColumn<Line>();
  const columns: LineColumn<Line>[] = [
    { label: "Item", width: "320px", full: true, stick: true, cell: (line, put, i) => <Item line={line} put={put} row={i + 1} low={lowestOf(line, vendors)} history={bought[line.partNumber.trim()]} standard={Number(parts?.get(normPart(line.partNumber))?.standardPrice ?? 0)} /> },
    { ...quantity, cell: (line, put, i) => (line.poId ? <span className="cell block">{jumlah(line.quantity)}</span> : quantity.cell(line, put, i)) },
    { ...unit, cell: (line, put, i) => (line.poId ? <span className="cell block">{line.unit}</span> : unit.cell(line, put, i)) },
    ...vendors.map((v): LineColumn<Line> => ({ key: v.id, label: v.name, width: "176px", num: true, wrap: true, cell: (line, put, i) => <div><Offer line={line} put={put} vendor={v} row={i + 1} low={lowestOf(line, vendors)} rivals={offersOf(line, vendors).length} /></div> })),
  ];

  return (
    <RecordPage
      form={form}
      title={record?.number ?? "New price inquiry"}
      kind="Vendor price comparison"
      listLabel="Price comparison"
      api="/api/price-inquiries"
      area={["purchasing"]}
      type="PriceInquiry"
      files
      broad
      status={{ kind: "PriceInquiry", value: status, onMove: record && ((to) => act({ status: to }, "Price inquiry stage updated")) }}
      actions={record && status !== "cancelled" && (
        <>
          {ready.length > 0 && <Button type="button" disabled={!!busy} onClick={makeOrders}>Create POs from {counted(ready.length, "item")}</Button>}
          {status === "draft" && vendors.length > 0 && <Button type="button" variant={ready.length ? "outline" : "default"} disabled={!!busy} onClick={() => act({ status: "open" }, "Awaiting vendor prices")}>Sent to vendors</Button>}
        </>
      )}
      menu={record && status !== "cancelled" ? [{ label: "Cancel price inquiry", icon: Ban, onSelect: () => act({ status: "cancelled" }, "Price inquiry cancelled"), edits: true }] : []}
      remove={record && { rule: REMOVAL.PriceInquiry, row: record }}
    >
      <Section fields>
        <Field label="Requirement" required><Input {...bind("title")} placeholder="Crane spare parts for Waskita" /></Field>
        <Field label="Date" required><Input {...bind("inquiryDate")} type="date" /></Field>
        <Field label="For Sales Order" hint="POs created from here are linked to this order.">
          <OrderPicker
            value={draft.soId}
            known={record?.salesOrder?.soNumber}
            only={(o) => o.status !== "cancelled"}
            placeholder="Not tied to a sale"
            onChange={(soId, row) => {
              set({ soId });
              setOrder(row?.soNumber ?? "");
              if (soId && lines.every((l) => !l.id && !l.description.trim())) void pull(soId);
            }}
          />
        </Field>
        {record?.rfq && <Value label="For customer RFQ">{seesSales ? <Link className="link" href={`/sales/rfq/${record.rfq.id}`}>{record.rfq.number}</Link> : record.rfq.number}</Value>}
        {record?.purchaseRequest && <Value label="From request"><Link className="link" href={`/supply-chain/purchase-requests/${record.purchaseRequest.id}`}>{record.purchaseRequest.requestNumber}</Link></Value>}
        <Field label="Needed by"><Input {...bind("neededDate")} type="date" /></Field>
        <Field label="Note" wide><Textarea {...bind("notes")} rows={2} /></Field>
      </Section>
      <Section title="Vendors asked for prices">
        <ul className="picks">
          {vendors.map((v) => (
            <li key={v.id} className="pick">
              {v.name}
              {!lines.some((l) => l.poId && l.awarded === v.id) && <button type="button" aria-label={`Remove ${v.name}`} title="Remove this vendor" onClick={() => void release(v)}><X aria-hidden="true" /></button>}
            </li>
          ))}
          <li className="pick-add"><SupplierPicker value="" aria-label="Add vendor" placeholder="Add vendor" only={(s) => !vendors.some((v) => v.id === s.id)} onChange={(_, s) => { if (s) set({ vendors: [...vendors, { id: s.id, name: s.name }] }); }} /></li>
        </ul>
      </Section>
      <Section
        title="Price per item"
        note={vendors.length ? "Enter unit prices before PPN, then choose a vendor for each item." : "Add vendors above to show their price columns."}
        tools={draft.soId ? <Button type="button" variant="soft" size="sm" onClick={() => void pull(draft.soId)}>Copy items from {order}</Button> : undefined}
      >
        <Lines label="Price per item" lines={lines} onChange={(next) => set({ lines: next })} columns={columns} blank={blank} fixed={(l) => !!l.poId} addLabel="Add item" />
      </Section>
      <Compare lines={lines} vendors={vendors} onVendor={(v) => award((l) => (priceFrom(l, v) > 0 ? v : ""))} onLowest={() => award((l) => vendors.find((v) => priceFrom(l, v.id) === lowestOf(l, vendors))?.id ?? "")} />
    </RecordPage>
  );
}

/** What each part number was bought for before; asked once per number. */
function useBought(partNumbers: string[]) {
  const [known, setKnown] = useState<Record<string, VendorPrice[]>>({});
  const missing = [...new Set(partNumbers)].filter((p) => p && !known[p]).join("\n");
  useEffect(() => {
    if (!missing) return;
    const asked = missing.split("\n");
    let alive = true;
    request<{ history: VendorPrice[][] }>("/api/price-history", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: asked.map((partNumber) => ({ partNumber, description: "" })) }) })
      .then(({ history }) => { if (alive) setKnown((k) => ({ ...k, ...Object.fromEntries(asked.map((p, i) => [p, history[i]])) })); })
      .catch(() => {});
    return () => { alive = false; };
  }, [missing]);
  return known;
}

interface CellProps {
  line: Line;
  put: (patch: Partial<Line>) => void;
  row: number;
  /** Infinity while nobody has quoted this line. */
  low: number;
}

function Item({ line, put, row, low, history, standard }: CellProps & { history?: VendorPrice[]; standard: number }) {
  return (
    <div className="line-name">
      {line.poId ? (
        <div className="cell">
          <strong className="font-semibold">{line.description}</strong>
          <p className="text-ink-2">{line.partNumber}</p>
          <p>Already turned into <Link className="link" href={`/supply-chain/purchase-orders/${line.poId}`}>{line.poNumber}</Link></p>
        </div>
      ) : (
        <>
          <PartField value={line.partNumber} aria-label={`Part number, line ${row}`} onChange={(partNumber, part, before) => put({ partNumber, ...(part && renames(line.description, before) ? { description: part.name, unit: part.unit?.code ?? line.unit } : {}) })} />
          <LineText value={line.description} aria-label={`Item name, line ${row}`} placeholder="Item name" onChange={(e) => put({ description: e.target.value })} />
        </>
      )}
      {line.soNumber && <p className="part-hint" data-tone="info">For {line.soNumber}</p>}
      {history && <p className="part-hint" data-tone="info">{history.length ? `Last purchased: ${history.slice(0, 3).map((h) => `${h.supplierName} ${rupiah(h.last)} (${tanggal(h.lastDate)})`).join("; ")}` : "Never purchased."}</p>}
      {standard > 0 && Number.isFinite(low) && <p className="part-hint" data-tone="info">Standard price {rupiah(standard)}. The lowest is {against(low, standard)}.</p>}
    </div>
  );
}

function Offer({ line, put, vendor, row, low, rivals }: CellProps & { vendor: Vendor; rivals: number }) {
  const quote = line.quotes[vendor.id] ?? { price: 0, lead: "", notes: null };
  const chosen = line.awarded === vendor.id;
  const change = (patch: Partial<Quote>) => {
    const next = { ...quote, ...patch };
    put({ quotes: { ...line.quotes, [vendor.id]: next }, ...(chosen && !next.price ? { awarded: "" } : {}) });
  };
  const rank = quote.price > 0 && rivals > 1 ? (quote.price === low ? "Lowest" : above(quote.price, low)) : "";

  if (line.poId) {
    return (
      <div className="offer" data-chosen={chosen ? "" : undefined}>
        <span className="cell strong block">{quote.price ? nominal(quote.price) : "-"}</span>
        {(rank || chosen) && <p className="offer-foot"><span data-best={rank === "Lowest" ? "" : undefined}>{rank}</span>{chosen && <Badge tone="info">Chosen</Badge>}</p>}
      </div>
    );
  }
  return (
    <div className="offer" data-chosen={chosen ? "" : undefined}>
      <NumberInput money blank value={quote.price} onValue={(price) => change({ price })} placeholder="Unit price" aria-label={`${vendor.name} price, line ${row}`} />
      {quote.price > 0 && (
        <>
          <label className="offer-lead">Delivery <Input inputMode="numeric" maxLength={3} value={quote.lead} placeholder="?" onChange={(e) => change({ lead: e.target.value.replace(/\D/g, "") })} aria-label={`${vendor.name} delivery time in days, line ${row}`} /> days</label>
          <div className="offer-foot">
            <span data-best={rank === "Lowest" ? "" : undefined}>{rank}</span>
            <button type="button" className="offer-pick" aria-pressed={chosen} aria-label={`${chosen ? "Deselect" : "Choose"} ${vendor.name} for line ${row}`} onClick={() => put({ awarded: chosen ? "" : vendor.id })}>{chosen ? "Chosen" : "Choose"}</button>
          </div>
        </>
      )}
    </div>
  );
}

/** Totals per vendor, next to what splitting the order over the cheapest vendors would cost. */
function Compare({ lines, vendors, onVendor, onLowest }: { lines: Line[]; vendors: Vendor[]; onVendor: (vendor: string) => void; onLowest: () => void }) {
  const named = lines.filter((l) => l.description.trim());
  const add = (rows: { line: Line; price: number }[]) => rows.filter((r) => r.price > 0).reduce((s, r) => s + times(r.line.quantity, r.price), 0);
  const priced = named.filter((l) => offersOf(l, vendors).length);
  if (!priced.length) return null;

  const totals = vendors.map((v) => {
    const quoted = named.filter((l) => priceFrom(l, v.id) > 0);
    return { ...v, quoted: quoted.length, total: add(quoted.map((line) => ({ line, price: priceFrom(line, v.id) }))) };
  });
  const whole = totals.filter((t) => t.quoted === named.length).sort((a, b) => a.total - b.total);
  const split = add(priced.map((line) => ({ line, price: lowestOf(line, vendors) })));
  const chosen = named.filter((l) => l.awarded);
  const open = named.some((l) => !l.poId);
  const count = (n: number) => `${n} of ${counted(named.length, "item")}`;
  const saving = whole.length > 0 && priced.length === named.length ? whole[0].total - split : 0;

  return (
    <Section title="Compare totals" note="Before PPN.">
      <table className="plain">
        <thead><tr><th scope="col">Vendor</th><th scope="col" className="num">Total</th>{open && vendors.length > 0 && <th scope="col"><span className="sr-only">Choose</span></th>}</tr></thead>
        <tbody>
          {totals.map((t) => (
            <tr key={t.id}>
              <td>{t.name}<span className="block text-ink-2">{count(t.quoted)}</span></td>
              <td className="num"><strong className="font-semibold">{t.quoted ? rupiah(t.total) : "-"}</strong>{whole.length > 1 && t.quoted === named.length && <span className="block text-ink-2" data-best={t.id === whole[0].id ? "" : undefined}>{t.id === whole[0].id ? "Lowest" : above(t.total, whole[0].total)}</span>}</td>
              {open && <td className="num"><Button type="button" size="sm" variant="outline" disabled={!t.quoted} aria-label={`Choose everything from ${t.name}`} onClick={() => onVendor(t.id)}>Choose all</Button></td>}
            </tr>
          ))}
          {vendors.length > 1 && (
            <tr>
              <td>Cheapest vendor per item<span className="block text-ink-2">{count(priced.length)}{saving > 0 && `, saves ${rupiah(saving)} over a single vendor`}</span></td>
              <td className="num"><strong className="font-semibold">{rupiah(split)}</strong></td>
              {open && <td className="num"><Button type="button" size="sm" variant="outline" onClick={onLowest}>Choose cheapest</Button></td>}
            </tr>
          )}
          <tr>
            <td><strong className="font-semibold">Your choice</strong><span className="block text-ink-2">{count(chosen.length)}</span></td>
            <td className="num"><strong className="text-[16px] font-bold">{chosen.length ? rupiah(add(chosen.map((line) => ({ line, price: priceFrom(line, line.awarded) })))) : "-"}</strong></td>
            {open && <td />}
          </tr>
        </tbody>
      </table>
    </Section>
  );
}
