"use client";

import { useSearchParams } from "next/navigation";
import { CircleOff, CirclePlay, History } from "lucide-react";
import { Field, Loaded, RecordPage, Section } from "@/components/record";
import { Input, Select, Textarea } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { useChoices, useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { useRecordForm } from "@/lib/use-record-form";

interface Product {
  id: string;
  companyId: string;
  sku: string;
  name: string;
  description: string | null;
  unitId: string;
  categoryId: string | null;
  standardPrice: string;
  itemType: string;
  brand: string | null;
  classification: string | null;
  interchange: string | null;
  isActive: boolean;
}

interface Unit {
  id: string;
  code: string;
  name: string;
}

interface Category {
  id: string;
  name: string;
}

export function ProductForm({ id }: { id?: string }) {
  const sku = useSearchParams().get("sku") ?? "";
  const record = useRecords<Product>(id ? `/api/products/${id}` : null);
  const units = useChoices<Unit>("/api/units");
  const categories = useChoices<Category>("/api/categories");
  return <Loaded of={[record, units, categories]}>{() => <Sheet record={record.data} units={units.data ?? []} categories={categories.data ?? []} sku={sku} />}</Loaded>;
}

function Sheet({ record, units, categories, sku }: { record?: Product; units: Unit[]; categories: Category[]; sku: string }) {
  const form = useRecordForm({
    api: "/api/products",
    list: "/operational/products",
    noun: "Product",
    record,
    make: (p) => ({
      sku: p?.sku ?? sku,
      name: p?.name ?? "",
      itemType: p?.itemType ?? "goods",
      unitId: p?.unitId ?? units.find((u) => u.code === "PCS")?.id ?? "",
      standardPrice: Number(p?.standardPrice ?? 0),
      categoryId: p?.categoryId ?? "",
      brand: p?.brand ?? "",
      classification: p?.classification ?? "",
      interchange: p?.interchange ?? "",
      description: p?.description ?? "",
      isActive: p?.isActive ?? true,
    }),
    body: (d) => ({ ...d, categoryId: d.categoryId || null }),
  });
  const { bind, num, act, isNew } = form;

  return (
    <RecordPage
      form={form}
      title={record?.name ?? "New product"}
      kind={record ? record.sku : "Product or service"}
      listLabel="Products & parts"
      api="/api/products"
      area={["operational", "purchasing", "warehouse"]}
      type="Product"
      notices={record && !record.isActive && <p className="note" data-tone="warning">This product is inactive. Reactivate it from the menu at the top right if it is sold again.</p>}
      menu={record && [
        { label: "Purchase price history", icon: History, href: `/supply-chain/price-history?q=${encodeURIComponent(record.sku)}` },
        record.isActive
          ? { label: "Deactivate", icon: CircleOff, onSelect: () => act({ isActive: false }, "Product deactivated"), edits: true }
          : { label: "Reactivate", icon: CirclePlay, onSelect: () => act({ isActive: true }, "Product active again"), edits: true },
      ]}
      remove={record && { rule: REMOVAL.Product, row: record }}
    >
      <Section fields>
        <Field label="Name" required><Input {...bind("name")} autoFocus={isNew} placeholder="Bushing Spring" /></Field>
        <Field label="Part number" required hint={isNew ? "Cannot be changed after saving." : undefined}><Input {...bind("sku")} readOnly={!isNew} autoComplete="off" spellCheck={false} /></Field>
        <Field label="Type" hint="Services are not counted as stock."><Select {...bind("itemType")}><option value="goods">Goods</option><option value="service">Service</option></Select></Field>
        <Field label="Unit" required><Select {...bind("unitId")}><option value="">Choose a unit</option>{units.map((u) => <option key={u.id} value={u.id}>{u.code === u.name ? u.code : `${u.code} (${u.name})`}</option>)}</Select></Field>
        <Field label="Standard price (Rp)" hint="Filled in automatically when this item is chosen on a PO."><NumberInput money {...num("standardPrice")} /></Field>
        <Field label="Category"><Select {...bind("categoryId")}><option value="">No category</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
      </Section>
      <Section title="Part details" fields>
        <Field label="Brand"><Input {...bind("brand")} placeholder="Hino" /></Field>
        <Field label="Classification"><Input {...bind("classification")} placeholder="Genuine" /></Field>
        <Field label="Alternative numbers" hint="Other numbers for the same part. They are searched too when choosing an item."><Input {...bind("interchange")} autoComplete="off" spellCheck={false} /></Field>
        <Field label="Description" wide><Textarea {...bind("description")} rows={2} /></Field>
      </Section>
    </RecordPage>
  );
}
