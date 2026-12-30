"use client";

import { useCanEdit } from "@/components/permissions";
import { Picker, type Choice } from "@/components/ui/picker";
import { rupiah } from "@/lib/format";
import { useChoices } from "@/lib/records";
import type { Area } from "@/lib/rbac-shared";

interface Source<T> {
  url: string;
  choice: (row: T) => Choice;
  placeholder: string;
  href?: (id: string) => string;
  create?: { label: string; href: string; area: Area[] };
}

interface Props<T> {
  value: string;
  onChange: (value: string, row?: T) => void;
  /** Label to show for a value that is no longer among the choices. */
  known?: string;
  /** Narrows the choices. */
  only?: (row: T) => boolean;
  placeholder?: string;
  id?: string;
  required?: boolean;
  disabled?: boolean;
  "aria-label"?: string;
  "aria-describedby"?: string;
}

/** A picker bound to one list endpoint. */
function pickerOf<T extends { id: string }>(source: Source<T>) {
  return function RecordPicker({ onChange, known, only, placeholder = source.placeholder, ...props }: Props<T>) {
    const { data, error, reload } = useChoices<T>(source.url);
    const mayCreate = useCanEdit(source.create?.area ?? []);
    const choices = data?.filter((row) => !only || only(row)).map(source.choice);
    return (
      <Picker
        {...props}
        choices={choices}
        known={known}
        error={error}
        onRetry={reload}
        placeholder={placeholder}
        href={source.href}
        create={mayCreate && source.create ? { label: source.create.label, href: () => source.create!.href } : undefined}
        onChange={(value) => onChange(value, data?.find((row) => row.id === value))}
      />
    );
  };
}

export interface CustomerRow { id: string; code: string; name: string; address?: string | null; city?: string | null; npwp?: string | null; paymentTerms?: string | null }
export const CustomerPicker = pickerOf<CustomerRow>({
  url: "/api/customers", placeholder: "Search customer name or code", choice: (c) => ({ value: c.id, label: c.name, note: c.code }),
  href: (id) => `/sales/customers/${id}`, create: { label: "New customer", href: "/sales/customers/new", area: ["sales"] },
});

export interface SupplierRow { id: string; code: string; name: string; paymentTerms?: string | null; bankName?: string | null; bankAccount?: string | null }
export const SupplierPicker = pickerOf<SupplierRow>({
  url: "/api/suppliers", placeholder: "Search vendor name or code", choice: (s) => ({ value: s.id, label: s.name, note: s.code }),
  href: (id) => `/supply-chain/suppliers/${id}`, create: { label: "New vendor", href: "/supply-chain/suppliers/new", area: ["purchasing"] },
});

export interface WarehouseRow { id: string; code: string; name: string }
export const WarehousePicker = pickerOf<WarehouseRow>({
  url: "/api/warehouses", placeholder: "Choose a warehouse", choice: (w) => ({ value: w.id, label: w.name, note: w.code }),
  href: (id) => `/supply-chain/warehouses/${id}`, create: { label: "New warehouse", href: "/supply-chain/warehouses/new", area: ["warehouse"] },
});

export interface ProjectRow { id: string; projectNumber: string; projectName: string }
export const ProjectPicker = pickerOf<ProjectRow>({
  url: "/api/projects", placeholder: "Search project name or number", choice: (p) => ({ value: p.id, label: p.projectName, note: p.projectNumber }),
  href: (id) => `/operational/projects/${id}`, create: { label: "New project", href: "/operational/projects/new", area: ["operational"] },
});

export interface EmployeeRow { id: string; employeeNumber: string; name: string; status: string }
export const EmployeePicker = pickerOf<EmployeeRow>({
  url: "/api/employees", placeholder: "Search employee name or number", choice: (e) => ({ value: e.id, label: e.name, note: e.employeeNumber }),
  href: (id) => `/hr/employees/${id}`, create: { label: "New employee", href: "/hr/employees/new", area: ["hr"] },
});

export interface OrderRow { id: string; soNumber: string; poNumber: string; status: string; customerId: string; projectId?: string | null; customer: { name: string }; progress?: { key: string; service?: boolean } }
export const OrderPicker = pickerOf<OrderRow>({
  url: "/api/sales-orders", placeholder: "Search SO number, PO number, or customer", choice: (o) => ({ value: o.id, label: o.soNumber, note: `${o.customer.name}, ${o.poNumber}` }),
  href: (id) => `/sales/orders/${id}`,
});

const left = (row: { grandTotal: string; paidAmount: string }) => Number(row.grandTotal) - Number(row.paidAmount);

export interface InvoiceRow { id: string; invoiceNumber: string; customerId: string; status: string; grandTotal: string; paidAmount: string; customer: { name: string } }
export const InvoicePicker = pickerOf<InvoiceRow>({
  url: "/api/invoices", placeholder: "Search invoice number or customer", choice: (i) => ({ value: i.id, label: i.invoiceNumber, note: `${i.customer.name}, balance ${rupiah(Math.max(left(i), 0))}` }),
  href: (id) => `/finance/invoices/${id}`,
});

export interface BillRow { id: string; billNumber: string; vendorInvoiceNumber: string | null; supplierId: string; status: string; grandTotal: string; paidAmount: string; supplier: { name: string } }
export const BillPicker = pickerOf<BillRow>({
  url: "/api/bills", placeholder: "Search bill number or vendor", choice: (b) => ({ value: b.id, label: b.billNumber, note: `${b.supplier.name}, balance ${rupiah(Math.max(left(b), 0))}` }),
  href: (id) => `/supply-chain/bills/${id}`,
});

export interface PurchaseOrderRow {
  id: string;
  poNumber: string;
  status: string;
  supplierId: string;
  supplier: { name: string };
  stage: { receiptId?: string | null };
  items: { id: string; productId: string | null; partNumber?: string | null; description: string; quantity: string; receivedQty: string; unit: string | null; unitPrice: string }[];
}
export const PurchaseOrderPicker = pickerOf<PurchaseOrderRow>({
  url: "/api/purchase-orders", placeholder: "Search PO number or vendor", choice: (p) => ({ value: p.id, label: p.poNumber, note: p.supplier.name }),
  href: (id) => `/supply-chain/purchase-orders/${id}`,
});
