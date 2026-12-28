"use client";

import { useSearchParams } from "next/navigation";
import { WarehousePicker, type WarehouseRow } from "@/components/pickers";
import { Field, Loaded, RecordPage, Section, Value } from "@/components/record";
import { bookOf, type Part } from "@/components/record/part-field";
import { Input, Textarea } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Picker } from "@/components/ui/picker";
import { jumlah } from "@/lib/format";
import { useChoices } from "@/lib/records";
import { useRecordForm } from "@/lib/use-record-form";

interface Stock {
  quantity: string;
  warehouse: { id: string };
  product: { id: string };
}

interface Product extends Part {
  itemType: string;
}

const KINDS = [
  { value: "IN", label: "Stock in", hint: "Returned from the workshop, found, or opening balance. Record vendor deliveries as Goods receipts.", amount: "Quantity in", reason: "Opening balance" },
  { value: "OUT", label: "Stock out", hint: "Used by the workshop, damaged, or discarded. Record goods for customers as Delivery orders.", amount: "Quantity out", reason: "Used by the workshop" },
  { value: "ADJUSTMENT", label: "Physical count", hint: "Enter the quantity actually on the shelf. The difference is calculated for you.", amount: "Quantity on the shelf", reason: "Stock count" },
] as const;

export function StockMovementForm() {
  const query = useSearchParams();
  const warehouses = useChoices<WarehouseRow>("/api/warehouses");
  const products = useChoices<Product>("/api/products");
  const stocks = useChoices<Stock>("/api/stock");
  return (
    <Loaded of={[warehouses, products, stocks]}>
      {() => <Sheet warehouses={warehouses.data ?? []} products={(products.data ?? []).filter((p) => p.itemType !== "service")} stocks={stocks.data ?? []} productId={query.get("productId") ?? ""} />}
    </Loaded>
  );
}

function Sheet({ warehouses, products, stocks, productId }: { warehouses: WarehouseRow[]; products: Product[]; stocks: Stock[]; productId: string }) {
  const have = (warehouse: string, product: string) => stocks.filter((s) => s.warehouse.id === warehouse && s.product.id === product).reduce((sum, s) => sum + Number(s.quantity), 0);
  const form = useRecordForm({
    api: "/api/stock-movements",
    list: "/supply-chain/stock/movements",
    noun: "Movement",
    make: () => ({ type: "IN" as string, warehouseId: warehouses.length === 1 ? warehouses[0].id : "", productId, amount: 0, reason: "", notes: "" }),
    body: ({ amount, ...d }) => ({ ...d, quantity: d.type === "ADJUSTMENT" ? amount - have(d.warehouseId, d.productId) : amount }),
    check: (d) => {
      if (!d.warehouseId) return "Choose the warehouse first.";
      if (!d.productId) return "Choose the item first.";
      const now = have(d.warehouseId, d.productId);
      if (d.type === "ADJUSTMENT") return d.amount === now ? "The quantity on the shelf matches the recorded stock, so nothing needs adjusting." : undefined;
      if (d.amount <= 0) return "Enter the quantity.";
      if (d.type === "OUT" && d.amount > now) return `Only ${jumlah(now)} in stock, so ${jumlah(d.amount)} cannot go out.`;
    },
    scoped: false,
    paged: false,
  });
  const { draft, set, bind, pick, num } = form;
  const kind = KINDS.find((k) => k.value === draft.type) ?? KINDS[0];
  const product = products.find((p) => p.id === draft.productId);
  const known = !!draft.warehouseId && !!product;
  const now = have(draft.warehouseId, draft.productId);
  const after = draft.type === "ADJUSTMENT" ? draft.amount : draft.type === "OUT" ? now - draft.amount : now + draft.amount;
  const change = after - now;
  const unit = product?.unit?.code ?? "";

  return (
    <RecordPage form={form} title="New stock movement" kind="Stock movement" listLabel="Stock movements" area={["purchasing"]}>
      <Section fields>
        <div className="field field-wide" role="radiogroup" aria-labelledby="mutasi-jenis">
          <span className="field-label" id="mutasi-jenis">Type</span>
          <div>
            <div className="options">
              {KINDS.map((k) => <label key={k.value} className="option"><input type="radio" name="type" value={k.value} checked={draft.type === k.value} onChange={() => set({ type: k.value, amount: 0 })} />{k.label}</label>)}
            </div>
            <p className="field-hint">{kind.hint}</p>
          </div>
        </div>
        <Field label="Item" required>
          <Picker value={draft.productId} onChange={(id) => set({ productId: id })} choices={bookOf(products).choices.map((c, i) => ({ ...c, value: products[i].id }))} placeholder="Search part number or name" href={(id) => `/operational/products/${id}`} />
        </Field>
        <Field label="Warehouse" required><WarehousePicker {...pick("warehouseId")} /></Field>
        <Field label={kind.amount} required><NumberInput {...num("amount")} /></Field>
        {known && (
          <Value label="Stock">
            {jumlah(now)} {unit}{change !== 0 && <> becomes <strong className="font-semibold">{jumlah(after)} {unit}</strong>{draft.type === "ADJUSTMENT" && ` (difference ${change > 0 ? "+" : ""}${jumlah(change)})`}</>}
          </Value>
        )}
        <Field label="Reason"><Input {...bind("reason")} placeholder={kind.reason} /></Field>
        <Field label="Note" wide><Textarea {...bind("notes")} rows={2} /></Field>
      </Section>
    </RecordPage>
  );
}
