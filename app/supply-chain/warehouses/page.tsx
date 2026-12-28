"use client";

import { DataView, activeStatus, type Column } from "@/components/data-view";
import { WAREHOUSE, word } from "@/lib/labels";
import { REMOVAL } from "@/lib/removal";

interface Warehouse {
  id: string;
  code: string;
  name: string;
  type: string;
  address: string | null;
  isActive: boolean;
  stocks: { id: string }[];
}

const columns: Column<Warehouse>[] = [
  { key: "name", label: "Name", value: (w) => w.name },
  { key: "code", label: "Code", value: (w) => w.code, muted: true },
  { key: "type", label: "Type", value: (w) => word(WAREHOUSE, w.type) },
  { key: "address", label: "Address", value: (w) => w.address, grow: true, muted: true },
  { key: "stock", label: "Item types", kind: "number", value: (w) => w.stocks.length },
];

export default function WarehousesPage() {
  return (
    <DataView<Warehouse>
      title="Warehouses"
      noun="warehouses"
      url="/api/warehouses"
      columns={columns}
      href={(w) => `/supply-chain/warehouses/${w.id}`}
      search={(w) => [w.name, w.code, w.address]}
      searchHint="Search name, code, or address"
      status={activeStatus()}
      board={false}
      create={{ label: "New warehouse", href: "/supply-chain/warehouses/new", area: ["purchasing"] }}
      remove={REMOVAL.Warehouse}
      empty="Add the warehouses or workshops where goods are kept, so stock has a location."
    />
  );
}
