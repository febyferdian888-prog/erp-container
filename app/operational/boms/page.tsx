"use client";

import { DataView, statusOf, type Column } from "@/components/data-view";
import { REMOVAL } from "@/lib/removal";

interface Bom {
  id: string;
  bomNumber: string;
  version: number;
  title: string;
  status: string;
  project: { projectNumber: string; projectName: string };
  items: { quantity: string; unitPrice: string; product: { sku: string; name: string } }[];
}

const columns: Column<Bom>[] = [
  { key: "number", label: "Number", value: (b) => b.bomNumber },
  { key: "title", label: "Title", value: (b) => b.title, grow: true },
  { key: "project", label: "Project", value: (b) => b.project.projectName },
  { key: "version", label: "Version", kind: "number", value: (b) => b.version },
  { key: "items", label: "Material", kind: "number", value: (b) => b.items.length, from: "lg" },
  { key: "total", label: "Estimated cost", kind: "money", value: (b) => b.items.reduce((sum, i) => sum + Number(i.quantity) * Number(i.unitPrice), 0), sum: true },
];

export default function BomsPage() {
  return (
    <DataView<Bom>
      title="BOMs"
      noun="BOMs"
      url="/api/boms"
      columns={columns}
      href={(b) => `/operational/boms/${b.id}`}
      search={(b) => [b.bomNumber, b.title, b.project.projectName, b.project.projectNumber, ...b.items.flatMap((i) => [i.product.sku, i.product.name])]}
      searchHint="Search number, title, project, or material"
      status={statusOf("BOM")}
      groups={[{ key: "proyek", label: "Project", of: (b) => b.project.projectName }]}
      create={{ label: "New BOM", href: "/operational/boms/new", area: ["operational"] }}
      remove={REMOVAL.BOM}
      empty="A BOM lists the materials for one unit of work and is the basis for project purchase requests."
    />
  );
}
