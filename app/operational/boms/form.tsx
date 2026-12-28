"use client";

import { useSearchParams } from "next/navigation";
import { Archive, ArchiveRestore, ShoppingCart } from "lucide-react";
import { useCanEdit } from "@/components/permissions";
import { ProjectPicker } from "@/components/pickers";
import { Field, Lines, Loaded, RecordPage, Section, Totals, Value, type LineColumn } from "@/components/record";
import { amountColumn, newPriced, priceColumn, quantityColumn, sumOf, times, type PricedGoods } from "@/components/record/goods";
import { bookOf, PartField, type Part } from "@/components/record/part-field";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { tanggal } from "@/lib/format";
import { normPart } from "@/lib/part-match";
import { useChoices, useRecords } from "@/lib/records";
import { REMOVAL } from "@/lib/removal";
import { useRecordForm } from "@/lib/use-record-form";

interface Bom {
  id: string;
  bomNumber: string;
  version: number;
  title: string;
  description: string | null;
  status: string;
  projectId: string;
  project: { projectName: string };
  approvedBy: string | null;
  approvedAt: string | null;
  items: { productId: string; unitId: string; quantity: string; unitPrice: string; notes: string | null; product: { sku: string; name: string }; unit: { code: string } }[];
}

interface Material extends Part {
  unitId: string;
}

interface Line extends PricedGoods {
  productId: string;
  unitId: string;
  notes: string;
}

const blank = (): Line => ({ ...newPriced, unit: "", productId: "", unitId: "", notes: "" });

export function BomForm({ id }: { id?: string }) {
  const record = useRecords<Bom>(id ? `/api/boms/${id}` : null);
  const products = useChoices<Material>("/api/products");
  return <Loaded of={[record, products]}>{() => <Sheet record={record.data} products={products.data ?? []} />}</Loaded>;
}

function Sheet({ record, products }: { record?: Bom; products: Material[] }) {
  const projectId = useSearchParams().get("projectId") ?? "";
  const mayRequest = useCanEdit(["purchasing"]);
  const form = useRecordForm({
    api: "/api/boms",
    list: "/operational/boms",
    noun: "BOM",
    record,
    scoped: false,
    make: (b) => ({
      projectId: b?.projectId ?? projectId,
      title: b?.title ?? "",
      description: b?.description ?? "",
      lines: b?.items.length
        ? b.items.map((i): Line => ({ partNumber: i.product.sku, description: i.product.name, productId: i.productId, unitId: i.unitId, unit: i.unit.code, quantity: Number(i.quantity), unitPrice: Number(i.unitPrice), subtotal: times(Number(i.quantity), Number(i.unitPrice)), notes: i.notes ?? "" }))
        : [blank()],
    }),
    body: ({ lines, ...d }) => ({ ...d, items: lines.map(({ productId, unitId, quantity, unitPrice, notes }) => ({ productId, unitId, quantity, unitPrice, notes })) }),
    check: (d) => {
      if (!d.projectId) return "Choose the project first.";
      for (const [i, line] of d.lines.entries()) {
        if (!line.productId) return line.partNumber.trim() ? `Part ${line.partNumber} on line ${i + 1} is not registered. Register it first, or choose one from the product list.` : `Choose the material for line ${i + 1}.`;
        if (line.quantity <= 0) return `The quantity on line ${i + 1} (${line.description}) is still 0.`;
      }
    },
  });
  const { draft, set, bind, pick, act, busy } = form;
  const status = record?.status ?? "draft";
  const parts = bookOf(products).parts as Map<string, Material>;

  const columns: LineColumn<Line>[] = [
    {
      label: "Part number", width: "200px",
      cell: (line, put) => (
        <PartField
          value={line.partNumber}
          onChange={(partNumber) => {
            const part = parts.get(normPart(partNumber));
            const unitPrice = Number(part?.standardPrice ?? 0);
            put(part
              ? { partNumber, productId: part.id, description: part.name, unitId: part.unitId, unit: part.unit?.code ?? "", unitPrice, subtotal: times(line.quantity, unitPrice) }
              : { partNumber, productId: "", description: "", unitId: "", unit: "" });
          }}
        />
      ),
    },
    { label: "Material", full: true, cell: (line) => <span className="cell block min-w-45">{line.description || <span className="text-ink-3">The name is filled in after you choose a part</span>}</span> },
    quantityColumn<Line>(),
    { label: "Unit", width: "76px", cell: (line) => <span className="cell block">{line.unit}</span> },
    priceColumn<Line>("Estimated price (Rp)"),
    amountColumn<Line>(),
    { label: "Note", width: "170px", cell: (line, put) => <Input value={line.notes} onChange={(e) => put({ notes: e.target.value })} /> },
  ];

  return (
    <RecordPage
      form={form}
      title={record ? record.title : "New BOM"}
      kind={record ? `${record.bomNumber}, version ${record.version}` : "Bill of Materials"}
      listLabel="BOMs"
      api="/api/boms"
      area={["operational"]}
      type="BOM"
      history={false}
      status={{ kind: "BOM", value: status }}
      actions={record && status === "draft" && <Button type="button" disabled={!!busy} onClick={() => act({ status: "active" }, "BOM approved and active")}>Approve BOM</Button>}
      menu={record && [
        ...(mayRequest && status !== "superseded" ? [{ label: "Create Purchase Request", icon: ShoppingCart, href: `/supply-chain/purchase-requests/new?bomId=${record.id}` }] : []),
        ...(status === "active" ? [{ label: "Mark as superseded", icon: Archive, onSelect: () => act({ status: "superseded" }, "BOM marked as superseded"), edits: true }] : []),
        ...(status === "superseded" ? [{ label: "Reactivate", icon: ArchiveRestore, onSelect: () => act({ status: "active" }, "BOM active again"), edits: true }] : []),
      ]}
      remove={record && { rule: REMOVAL.BOM, row: record }}
    >
      <Section fields>
        <Field label="Title" required><Input {...bind("title")} autoFocus={form.isNew} placeholder="Frame structure materials" /></Field>
        {record ? <Value label="Project">{record.project.projectName}</Value> : <Field label="Project" required><ProjectPicker {...pick("projectId")} /></Field>}
        {record?.approvedAt && status !== "draft" && <Value label="Approved">{tanggal(record.approvedAt)}, {record.approvedBy}</Value>}
        <Field label="Description" wide><Textarea {...bind("description")} rows={2} /></Field>
      </Section>
      <Section title="Material">
        <Lines label="Material" lines={draft.lines} onChange={(lines) => set({ lines })} columns={columns} blank={blank} addLabel="Add material" />
        <Totals rows={[]} grand={["Estimated material cost", sumOf(draft.lines)]} />
      </Section>
    </RecordPage>
  );
}
