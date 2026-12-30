import type { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { entityCompanyId, userHasCompanyAccess } from "@/lib/company-access";
import { prisma } from "@/lib/db";
import { counted, jumlah } from "@/lib/format";
import { getAccess } from "@/lib/rbac";
import { can, type Area, type Permissions } from "@/lib/rbac-shared";
import type { RelatedDoc, RelatedGroup } from "@/lib/related";
import { statusInfo, type StatusKind } from "@/lib/status";

const LAST = 8;
const live = { deletedAt: null };
const recent = { orderBy: { createdAt: "desc" as const }, take: LAST };

type Job = Promise<RelatedGroup | null>;

/** Which area must be viewable before the record's own connections are listed. */
const OWN_AREA: Record<string, Area[]> = {
  RFQ: ["sales"], Quotation: ["sales"], SalesOrder: ["sales", "purchasing", "warehouse"], Delivery: ["sales", "warehouse"], WorkHandover: ["sales", "operational"], Customer: ["sales"],
  Invoice: ["sales", "finance"], Payment: ["finance"], VendorPayment: ["finance"], JournalEntry: ["finance"],
  Bill: ["finance", "purchasing"],
  PurchaseRequest: ["purchasing", "warehouse"], PurchaseOrder: ["purchasing"], GoodsReceipt: ["purchasing", "warehouse"], PriceInquiry: ["purchasing"], Supplier: ["purchasing"], Warehouse: ["purchasing", "warehouse"],
  Product: ["operational", "purchasing", "warehouse"],
  Project: ["operational"], WorkOrder: ["operational"], BOM: ["operational"],
  Employee: ["hr"], Leave: ["hr"], Reimbursement: ["hr"],
};

/** Finders for one kind of document each; every one checks the caller's rights before it reads. */
function finders(perms: Permissions, companyId: string) {
  const own = { companyId, ...live };
  const may = (...areas: Area[]) => can(perms, areas, "view");
  const group = async (allowed: boolean, label: string, count: () => Promise<number>, docs: () => Promise<RelatedDoc[]>, all?: string): Job => {
    if (!allowed) return null;
    const [n, rows] = await Promise.all([count(), docs()]);
    return n ? { label, figure: String(n), docs: rows, all: n > rows.length ? all : undefined } : null;
  };
  const state = (kind: StatusKind, status: string) => statusInfo(kind, status).label;

  return {
    rfqs: (where: Prisma.RFQWhereInput, all?: string) => group(may("sales"), "RFQs",
      () => prisma.rFQ.count({ where: { ...own, ...where } }),
      async () => (await prisma.rFQ.findMany({ where: { ...own, ...where }, select: { id: true, number: true, status: true }, ...recent })).map((r) => ({ label: r.number, note: state("RFQ", r.status), href: `/sales/rfq/${r.id}` })), all),
    quotations: (where: Prisma.QuotationWhereInput, all?: string) => group(may("sales"), "Quotations",
      () => prisma.quotation.count({ where: { ...own, ...where } }),
      async () => (await prisma.quotation.findMany({ where: { ...own, ...where }, select: { id: true, number: true, status: true }, ...recent })).map((r) => ({ label: r.number, note: state("Quotation", r.status), href: `/sales/quotations/${r.id}` })), all),
    orders: (where: Prisma.SalesOrderWhereInput, all?: string) => group(may("sales", "purchasing", "warehouse"), "Sales Orders",
      () => prisma.salesOrder.count({ where: { ...own, ...where } }),
      async () => (await prisma.salesOrder.findMany({ where: { ...own, ...where }, select: { id: true, soNumber: true, poNumber: true }, ...recent })).map((r) => ({ label: r.soNumber, note: r.poNumber, href: `${may("sales") ? "/sales/orders" : "/supply-chain/sales-orders"}/${r.id}` })), all),
    deliveries: (where: Prisma.DeliveryWhereInput, all?: string) => group(may("sales", "warehouse"), "Delivery orders",
      () => prisma.delivery.count({ where: { ...own, ...where } }),
      async () => (await prisma.delivery.findMany({ where: { ...own, ...where }, select: { id: true, deliveryNumber: true, status: true }, ...recent })).map((r) => ({ label: r.deliveryNumber, note: state("Delivery", r.status), href: `/sales/delivery/${r.id}` })), all),
    handovers: (where: Prisma.WorkHandoverWhereInput, all?: string) => group(may("sales", "operational"), "BASTP",
      () => prisma.workHandover.count({ where: { ...own, ...where } }),
      async () => (await prisma.workHandover.findMany({ where: { ...own, ...where }, select: { id: true, number: true, status: true }, ...recent })).map((r) => ({ label: r.number, note: state("WorkHandover", r.status), href: `/sales/handovers/${r.id}` })), all),
    invoices: (where: Prisma.InvoiceWhereInput, all?: string) => group(may("sales", "finance"), "Invoices",
      () => prisma.invoice.count({ where: { ...own, ...where } }),
      async () => (await prisma.invoice.findMany({ where: { ...own, ...where }, select: { id: true, invoiceNumber: true, status: true }, ...recent })).map((r) => ({ label: r.invoiceNumber, note: state("Invoice", r.status), href: `/finance/invoices/${r.id}` })), all),
    receipts: (where: Prisma.PaymentWhereInput, all?: string) => group(may("finance"), "Receipts",
      () => prisma.payment.count({ where: { companyId, supplierId: null, ...where } }),
      async () => (await prisma.payment.findMany({ where: { companyId, supplierId: null, ...where }, select: { id: true, paymentNumber: true }, ...recent })).map((r) => ({ label: r.paymentNumber, href: `/finance/kwitansi/${r.id}` })), all),
    vendorPayments: (where: Prisma.PaymentWhereInput, all?: string) => group(may("finance"), "Payments",
      () => prisma.payment.count({ where: { companyId, supplierId: { not: null }, ...where } }),
      async () => (await prisma.payment.findMany({ where: { companyId, supplierId: { not: null }, ...where }, select: { id: true, paymentNumber: true }, ...recent })).map((r) => ({ label: r.paymentNumber, href: `/supply-chain/vendor-payments/${r.id}` })), all),
    purchaseOrders: (where: Prisma.PurchaseOrderWhereInput, all?: string) => group(may("purchasing"), "Vendor POs",
      () => prisma.purchaseOrder.count({ where: { ...own, ...where } }),
      async () => (await prisma.purchaseOrder.findMany({ where: { ...own, ...where }, select: { id: true, poNumber: true, supplier: { select: { name: true } } }, ...recent })).map((r) => ({ label: r.poNumber, note: r.supplier.name, href: `/supply-chain/purchase-orders/${r.id}` })), all),
    requests: (where: Prisma.PurchaseRequestWhereInput, all?: string) => group(may("purchasing", "warehouse"), "Purchase Requests",
      () => prisma.purchaseRequest.count({ where: { ...own, ...where } }),
      async () => (await prisma.purchaseRequest.findMany({ where: { ...own, ...where }, select: { id: true, requestNumber: true, status: true }, ...recent })).map((r) => ({ label: r.requestNumber, note: state("PurchaseRequest", r.status), href: `/supply-chain/purchase-requests/${r.id}` })), all),
    goods: (where: Prisma.GoodsReceiptWhereInput, all?: string) => group(may("purchasing", "warehouse"), "Goods receipts",
      () => prisma.goodsReceipt.count({ where: { ...own, ...where } }),
      async () => (await prisma.goodsReceipt.findMany({ where: { ...own, ...where }, select: { id: true, receiptNumber: true, status: true }, ...recent })).map((r) => ({ label: r.receiptNumber, note: state("GoodsReceipt", r.status), href: `/supply-chain/goods-receipts/${r.id}` })), all),
    bills: (where: Prisma.BillWhereInput, all?: string) => group(may("finance", "purchasing"), "Vendor bills",
      () => prisma.bill.count({ where: { ...own, ...where } }),
      async () => (await prisma.bill.findMany({ where: { ...own, ...where }, select: { id: true, billNumber: true, status: true }, ...recent })).map((r) => ({ label: r.billNumber, note: state("Bill", r.status), href: `/supply-chain/bills/${r.id}` })), all),
    inquiries: (where: Prisma.PriceInquiryWhereInput, all?: string) => group(may("purchasing"), "Price inquiries",
      () => prisma.priceInquiry.count({ where: { ...own, ...where } }),
      async () => (await prisma.priceInquiry.findMany({ where: { ...own, ...where }, select: { id: true, number: true, title: true }, ...recent })).map((r) => ({ label: r.number, note: r.title, href: `/supply-chain/price-inquiries/${r.id}` })), all),
    projects: (where: Prisma.ProjectWhereInput, all?: string) => group(may("operational"), "Projects",
      () => prisma.project.count({ where: { ...own, ...where } }),
      async () => (await prisma.project.findMany({ where: { ...own, ...where }, select: { id: true, projectNumber: true, projectName: true }, ...recent })).map((r) => ({ label: r.projectName, note: r.projectNumber, href: `/operational/projects/${r.id}` })), all),
    workOrders: (where: Prisma.WorkOrderWhereInput, all?: string) => group(may("operational"), "Work orders",
      () => prisma.workOrder.count({ where: { ...own, ...where } }),
      async () => (await prisma.workOrder.findMany({ where: { ...own, ...where }, select: { id: true, orderNumber: true, status: true }, ...recent })).map((r) => ({ label: r.orderNumber, note: state("WorkOrder", r.status), href: `/operational/work-orders/${r.id}` })), all),
    boms: (where: Prisma.BOMWhereInput, all?: string) => group(may("operational"), "BOMs",
      () => prisma.bOM.count({ where: { ...live, ...where } }),
      async () => (await prisma.bOM.findMany({ where: { ...live, ...where }, select: { id: true, bomNumber: true, title: true }, ...recent })).map((r) => ({ label: r.bomNumber, note: r.title, href: `/operational/boms/${r.id}` })), all),
    leaves: (where: Prisma.LeaveWhereInput, all?: string) => group(may("hr"), "Leave",
      () => prisma.leave.count({ where }),
      async () => (await prisma.leave.findMany({ where, select: { id: true, startDate: true, status: true, days: true }, ...recent })).map((r) => ({ label: `${counted(r.days, "day")}`, note: state("Leave", r.status), href: `/hr/leaves/${r.id}` })), all),
    claims: (where: Prisma.ReimbursementWhereInput, all?: string) => group(may("hr"), "Reimbursements",
      () => prisma.reimbursement.count({ where }),
      async () => (await prisma.reimbursement.findMany({ where, select: { id: true, reimbursementNumber: true, status: true }, ...recent })).map((r) => ({ label: r.reimbursementNumber, note: state("Reimbursement", r.status), href: `/hr/reimbursements/${r.id}` })), all),
    employees: (where: Prisma.EmployeeWhereInput) => group(may("hr"), "Employees",
      () => prisma.employee.count({ where: { ...own, ...where } }),
      async () => (await prisma.employee.findMany({ where: { ...own, ...where }, select: { id: true, name: true, position: true }, ...recent })).map((r) => ({ label: r.name, note: r.position ?? undefined, href: `/hr/employees/${r.id}` }))),
    journal: (sourceType: string, sourceId: string) => group(may("finance"), "Journals",
      () => prisma.journalEntry.count({ where: { companyId, sourceType, sourceId } }),
      async () => (await prisma.journalEntry.findMany({ where: { companyId, sourceType, sourceId }, select: { id: true, entryNumber: true, status: true }, ...recent })).map((r) => ({ label: r.entryNumber, note: state("JournalEntry", r.status), href: `/finance/journal-entries/${r.id}` }))),
  };
}

async function connections(type: string, id: string, perms: Permissions, companyId: string): Promise<Job[]> {
  const f = finders(perms, companyId);
  const find = (path: string, q: string) => `${path}?q=${encodeURIComponent(q)}`;
  switch (type) {
    case "Customer": {
      const { name } = await prisma.customer.findUniqueOrThrow({ where: { id }, select: { name: true } });
      return [f.quotations({ customerId: id }, find("/sales/quotations", name)), f.orders({ customerId: id }, find("/sales/orders", name)), f.deliveries({ customerId: id }, find("/sales/delivery", name)), f.handovers({ salesOrder: { customerId: id } }, find("/sales/handovers", name)), f.invoices({ customerId: id }, find("/finance/invoices", name)), f.projects({ customerId: id }, find("/operational/projects", name))];
    }
    case "Supplier": {
      const { name } = await prisma.supplier.findUniqueOrThrow({ where: { id }, select: { name: true } });
      return [f.purchaseOrders({ supplierId: id }, find("/supply-chain/purchase-orders", name)), f.bills({ supplierId: id }, find("/supply-chain/bills", name)), f.vendorPayments({ supplierId: id }, find("/supply-chain/vendor-payments", name))];
    }
    case "RFQ":
      return [f.quotations({ rfqId: id })];
    case "Quotation":
      return [f.rfqs({ quotations: { some: { id } } }), f.orders({ quotationId: id })];
    case "SalesOrder": {
      const { soNumber } = await prisma.salesOrder.findUniqueOrThrow({ where: { id }, select: { soNumber: true } });
      return [f.quotations({ salesOrders: { some: { id } } }), f.inquiries({ soId: id }), f.purchaseOrders({ OR: [{ soId: id }, { sources: { some: { soId: id } } }] }, find("/supply-chain/purchase-orders", soNumber)), f.deliveries({ soId: id }, find("/sales/delivery", soNumber)), f.handovers({ soId: id }), f.invoices({ soId: id })];
    }
    case "Delivery":
      return [f.orders({ deliveries: { some: { id } } }), f.invoices({ OR: [{ deliveries: { some: { id } } }, { salesOrder: { deliveries: { some: { id } } } }] })];
    case "WorkHandover":
      return [f.orders({ handovers: { some: { id } } }), f.invoices({ salesOrder: { handovers: { some: { id } } } })];
    case "Invoice":
      return [f.orders({ invoices: { some: { id } } }), f.handovers({ salesOrder: { invoices: { some: { id } } } }), f.deliveries({ OR: [{ invoiceId: id }, { salesOrder: { invoices: { some: { id } } } }] }), f.receipts({ OR: [{ referenceType: "Invoice", referenceId: id }, { allocations: { some: { invoiceId: id } } }] }), f.journal("Invoice", id)];
    case "Payment":
    case "VendorPayment": {
      const { referenceId } = await prisma.payment.findUniqueOrThrow({ where: { id }, select: { referenceId: true } });
      const paid = { OR: [{ id: referenceId ?? "" }, { paymentAllocations: { some: { paymentId: id } } }] };
      return [type === "Payment" ? f.invoices(paid) : f.bills(paid), f.journal("Payment", id)];
    }
    case "Bill":
      return [f.purchaseOrders({ bills: { some: { id } } }), f.goods({ purchaseOrder: { bills: { some: { id } } } }), f.vendorPayments({ OR: [{ referenceType: "Bill", referenceId: id }, { allocations: { some: { billId: id } } }] }), f.journal("Bill", id)];
    case "PurchaseRequest":
      return [f.projects({ purchaseRequests: { some: { id } } }), f.purchaseOrders({ prId: id })];
    case "PurchaseOrder":
      return [f.requests({ purchaseOrders: { some: { id } } }), f.orders({ OR: [{ purchaseOrders: { some: { id } } }, { poSources: { some: { poId: id } } }] }), f.goods({ poId: id }), f.bills({ poId: id })];
    case "GoodsReceipt":
      return [f.purchaseOrders({ receipts: { some: { id } } }), f.bills({ purchaseOrder: { receipts: { some: { id } } } })];
    case "PriceInquiry":
      return [f.orders({ priceInquiries: { some: { id } } }), f.purchaseOrders({ inquiryItems: { some: { inquiryId: id } } })];
    case "Project": {
      const { projectName } = await prisma.project.findUniqueOrThrow({ where: { id }, select: { projectName: true } });
      return [f.orders({ projectId: id }), f.workOrders({ projectId: id }, find("/operational/work-orders", projectName)), f.boms({ projectId: id }, find("/operational/boms", projectName)), f.requests({ projectId: id }, find("/supply-chain/purchase-requests", projectName)), f.purchaseOrders({ projectId: id }), f.deliveries({ salesOrder: { projectId: id } }), f.invoices({ salesOrder: { projectId: id } }), f.claims({ projectId: id })];
    }
    case "WorkOrder":
      return [f.projects({ workOrders: { some: { id } } })];
    case "BOM":
      return [f.projects({ boms: { some: { id } } })];
    case "Employee": {
      const { name } = await prisma.employee.findUniqueOrThrow({ where: { id }, select: { name: true } });
      return [f.leaves({ employeeId: id }, find("/hr/leaves", name)), f.claims({ employeeId: id }, find("/hr/reimbursements", name))];
    }
    case "Leave":
      return [f.employees({ leaves: { some: { id } } })];
    case "Reimbursement":
      return [f.employees({ reimbursements: { some: { id } } }), f.projects({ reimbursements: { some: { id } } }), f.journal("Reimbursement", id)];
    case "Product": {
      const [{ sku, unit }, stock] = await Promise.all([
        prisma.product.findUniqueOrThrow({ where: { id }, select: { sku: true, unit: { select: { code: true } } } }),
        prisma.stock.aggregate({ where: { productId: id }, _sum: { quantity: true }, _count: true }),
      ]);
      const may = can(perms, ["purchasing"], "view");
      return [
        Promise.resolve(may && stock._count ? { label: "Stock", figure: `${jumlah(String(stock._sum.quantity ?? 0))} ${unit.code}`, docs: [], all: find("/supply-chain/stock", sku) } : null),
        Promise.resolve(may ? { label: "Purchase prices", figure: "History", docs: [], all: find("/supply-chain/price-history", sku) } : null),
      ];
    }
    case "Warehouse": {
      const [{ name }, count] = await Promise.all([
        prisma.warehouse.findUniqueOrThrow({ where: { id }, select: { name: true } }),
        prisma.stock.count({ where: { warehouseId: id, quantity: { gt: 0 } } }),
      ]);
      return [Promise.resolve({ label: "Stocked item types", figure: String(count), docs: [], all: find("/supply-chain/stock", name) })];
    }
    case "JournalEntry": {
      const entry = await prisma.journalEntry.findUniqueOrThrow({ where: { id }, select: { sourceType: true, sourceId: true } });
      const source = entry.sourceId ?? "";
      if (!source) return [];
      if (entry.sourceType === "Invoice") return [f.invoices({ id: source })];
      if (entry.sourceType === "Bill") return [f.bills({ id: source })];
      if (entry.sourceType === "Payment") return [f.receipts({ id: source }), f.vendorPayments({ id: source })];
      if (entry.sourceType === "Reimbursement") return [f.claims({ id: source })];
      return [];
    }
    default:
      return [];
  }
}

/** Counts and links of connected documents, limited to what the caller may open. */
export async function GET(req: NextRequest) {
  try {
    const access = await getAccess();
    if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const params = new URL(req.url).searchParams;
    const type = params.get("type") ?? "";
    const id = params.get("id") ?? "";
    const area = OWN_AREA[type];
    if (!area || !id) return NextResponse.json({ error: "Unknown data type" }, { status: 400 });
    if (!can(access.perms, area, "view")) return NextResponse.json({ error: "Your role may not access this data" }, { status: 403 });

    const companyId = await entityCompanyId(prisma, type === "VendorPayment" ? "Payment" : type, id);
    if (!companyId || !(await userHasCompanyAccess(prisma, access.userId, companyId))) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const groups = await Promise.all(await connections(type, id, access.perms, companyId));
    return NextResponse.json(groups.filter((g) => g !== null));
  } catch (error) {
    console.error("GET /api/related error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
