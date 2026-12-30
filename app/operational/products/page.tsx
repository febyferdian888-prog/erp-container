"use client";

import { DataView, activeStatus, type Column } from "@/components/data-view";
import { REMOVAL } from "@/lib/removal";

interface Product {
  id: string;
  sku: string;
  name: string;
  unit: { code: string; name: string };
  category: { name: string } | null;
  standardPrice: number | string;
  isActive: boolean;
}

const columns: Column<Product>[] = [
  { key: "sku", label: "Code", value: (p) => p.sku },
  { key: "name", label: "Name", value: (p) => p.name, grow: true },
  { key: "category", label: "Category", value: (p) => p.category?.name, muted: true, from: "lg" },
  { key: "unit", label: "Unit", value: (p) => p.unit.code },
  { key: "price", label: "Standard price", kind: "money", value: (p) => Number(p.standardPrice) || null },
];

export default function ProductsPage() {
  return (
    <DataView<Product>
      title="Products & parts"
      noun="products"
      url="/api/products"
      columns={columns}
      href={(p) => `/operational/products/${p.id}`}
      search={(p) => [p.sku, p.name, p.category?.name]}
      searchHint="Search code, name, or category"
      status={activeStatus()}
      groups={[
        { key: "kategori", label: "Category", of: (p) => p.category?.name ?? "" },
        { key: "satuan", label: "Unit", of: (p) => p.unit.name },
      ]}
      board={false}
      create={{ label: "New product", href: "/operational/products/new", area: ["operational", "purchasing", "warehouse"] }}
      remove={REMOVAL.Product}
      empty="Register parts and services here so their codes and names match across quotations, POs, and stock."
    />
  );
}
