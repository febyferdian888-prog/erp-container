import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAccess } from "@/lib/rbac";
import { can, type Area } from "@/lib/rbac-shared";
import type { SearchHit } from "@/lib/search";
import { statusInfo } from "@/lib/status";

const EACH = 5;
const MAX = 24;

/** Looks for documents and master data the caller's roles may open, inside the caller's own companies. */
export async function GET(req: NextRequest) {
  try {
    const access = await getAccess();
    if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 80);
    if (q.length < 2) return NextResponse.json([]);

    const memberships = await prisma.userMembership.findMany({ where: { userId: access.userId, isActive: true }, select: { companyId: true } });
    const companyId = { in: memberships.map((m) => m.companyId) };
    const live = { companyId, deletedAt: null };
    const like = { contains: q, mode: "insensitive" as const };
    const may = (...areas: Area[]) => can(access.perms, areas, "view");
    const recent = { orderBy: { createdAt: "desc" as const }, take: EACH };

    const jobs: Promise<SearchHit[]>[] = [];

    if (may("sales")) {
      jobs.push(
        prisma.quotation.findMany({ where: { ...live, OR: [{ number: like }, { customer: { name: like } }] }, select: { id: true, number: true, status: true, customer: { select: { name: true } } }, ...recent })
          .then((rows) => rows.map((r) => ({ id: r.id, kind: "Quotation", label: r.number, sub: `Quotation, ${r.customer.name}`, href: `/sales/quotations/${r.id}`, status: statusInfo("Quotation", r.status) }))),
        prisma.rFQ.findMany({ where: { ...live, OR: [{ number: like }, { title: like }] }, select: { id: true, number: true, status: true, customer: { select: { name: true } } }, ...recent })
          .then((rows) => rows.map((r) => ({ id: r.id, kind: "RFQ", label: r.number, sub: `RFQ, ${r.customer.name}`, href: `/sales/rfq/${r.id}`, status: statusInfo("RFQ", r.status) }))),
        prisma.customer.findMany({ where: { ...live, OR: [{ name: like }, { code: like }] }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" }, take: EACH })
          .then((rows) => rows.map((r) => ({ id: r.id, kind: "Customer", label: r.name, sub: `Customer ${r.code}`, href: `/sales/customers/${r.id}` }))),
      );
    }
    if (may("sales", "warehouse")) {
      jobs.push(
        prisma.delivery.findMany({ where: { ...live, OR: [{ deliveryNumber: like }] }, select: { id: true, deliveryNumber: true, status: true, customer: { select: { name: true } } }, ...recent })
          .then((rows) => rows.map((r) => ({ id: r.id, kind: "Delivery order", label: r.deliveryNumber, sub: `Delivery order, ${r.customer.name}`, href: `/sales/delivery/${r.id}`, status: statusInfo("Delivery", r.status) }))),
      );
    }
    if (may("sales", "operational")) {
      jobs.push(
        prisma.workHandover.findMany({ where: { ...live, OR: [{ number: like }, { works: like }] }, select: { id: true, number: true, status: true, salesOrder: { select: { customer: { select: { name: true } } } } }, ...recent })
          .then((rows) => rows.map((r) => ({ id: r.id, kind: "BASTP", label: r.number, sub: `BASTP, ${r.salesOrder.customer.name}`, href: `/sales/handovers/${r.id}`, status: statusInfo("WorkHandover", r.status) }))),
      );
    }
    if (may("purchasing", "warehouse")) {
      jobs.push(
        prisma.purchaseRequest.findMany({ where: { ...live, OR: [{ requestNumber: like }, { requestedBy: like }] }, select: { id: true, requestNumber: true, status: true, department: true }, ...recent })
          .then((rows) => rows.map((r) => ({ id: r.id, kind: "Purchase Request", label: r.requestNumber, sub: r.department ? `Purchase Request, ${r.department}` : "Purchase Request", href: `/supply-chain/purchase-requests/${r.id}`, status: statusInfo("PurchaseRequest", r.status) }))),
        prisma.goodsReceipt.findMany({ where: { ...live, receiptNumber: like }, select: { id: true, receiptNumber: true, status: true, purchaseOrder: { select: { poNumber: true } } }, ...recent })
          .then((rows) => rows.map((r) => ({ id: r.id, kind: "Goods receipt", label: r.receiptNumber, sub: `Goods receipt, ${r.purchaseOrder.poNumber}`, href: `/supply-chain/goods-receipts/${r.id}`, status: statusInfo("GoodsReceipt", r.status) }))),
      );
    }
    if (may("sales", "finance")) {
      jobs.push(
        prisma.invoice.findMany({ where: { ...live, OR: [{ invoiceNumber: like }, { taxInvoiceNumber: like }, { customer: { name: like } }] }, select: { id: true, invoiceNumber: true, status: true, customer: { select: { name: true } } }, ...recent })
          .then((rows) => rows.map((r) => ({ id: r.id, kind: "Invoice", label: r.invoiceNumber, sub: `Invoice, ${r.customer.name}`, href: `/finance/invoices/${r.id}`, status: statusInfo("Invoice", r.status) }))),
      );
    }
    if (may("sales", "purchasing", "warehouse")) {
      const page = may("sales") ? "/sales/orders" : "/supply-chain/sales-orders";
      jobs.push(
        prisma.salesOrder.findMany({ where: { ...live, OR: [{ soNumber: like }, { poNumber: like }, { customer: { name: like } }] }, select: { id: true, soNumber: true, poNumber: true, customer: { select: { name: true } } }, ...recent })
          .then((rows) => rows.map((r) => ({ id: r.id, kind: "Sales Order", label: r.soNumber, sub: `PO ${r.poNumber}, ${r.customer.name}`, href: `${page}/${r.id}` }))),
      );
    }
    if (may("finance")) {
      jobs.push(
        prisma.payment.findMany({ where: { companyId, paymentNumber: like }, select: { id: true, paymentNumber: true, customer: { select: { name: true } }, supplier: { select: { name: true } } }, ...recent })
          .then((rows) => rows.map((r) => ({ id: r.id, kind: "Payment", label: r.paymentNumber, sub: r.supplier ? `Vendor payment, ${r.supplier.name}` : `Receipt, ${r.customer?.name ?? "no customer"}`, href: r.supplier ? `/supply-chain/vendor-payments/${r.id}` : `/finance/kwitansi/${r.id}` }))),
      );
    }
    if (may("purchasing")) {
      jobs.push(
        prisma.purchaseOrder.findMany({ where: { ...live, OR: [{ poNumber: like }, { supplier: { name: like } }] }, select: { id: true, poNumber: true, status: true, supplier: { select: { name: true } } }, ...recent })
          .then((rows) => rows.map((r) => ({ id: r.id, kind: "Purchase Order", label: r.poNumber, sub: `Purchase Order, ${r.supplier.name}`, href: `/supply-chain/purchase-orders/${r.id}`, status: statusInfo("PurchaseOrder", r.status) }))),
      );
    }
    if (may("purchasing", "finance")) {
      jobs.push(
        prisma.bill.findMany({ where: { ...live, OR: [{ billNumber: like }, { vendorInvoiceNumber: like }, { supplier: { name: like } }] }, select: { id: true, billNumber: true, vendorInvoiceNumber: true, status: true, supplier: { select: { name: true } } }, ...recent })
          .then((rows) => rows.map((r) => ({ id: r.id, kind: "Vendor bill", label: r.vendorInvoiceNumber || r.billNumber, sub: `Vendor bill, ${r.supplier.name}`, href: `/supply-chain/bills/${r.id}`, status: statusInfo("Bill", r.status) }))),
        prisma.supplier.findMany({ where: { ...live, OR: [{ name: like }, { code: like }] }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" }, take: EACH })
          .then((rows) => rows.map((r) => ({ id: r.id, kind: "Vendor", label: r.name, sub: `Vendor ${r.code}`, href: `/supply-chain/suppliers/${r.id}` }))),
      );
    }
    if (may("purchasing", "operational", "warehouse")) {
      jobs.push(
        prisma.product.findMany({ where: { ...live, OR: [{ sku: like }, { name: like }] }, select: { id: true, sku: true, name: true }, orderBy: { sku: "asc" }, take: EACH })
          .then((rows) => rows.map((r) => ({ id: r.id, kind: "Product", label: r.sku, sub: r.name, href: `/operational/products/${r.id}` }))),
      );
    }
    if (may("operational")) {
      jobs.push(
        prisma.project.findMany({ where: { ...live, OR: [{ projectNumber: like }, { projectName: like }] }, select: { id: true, projectNumber: true, projectName: true, status: true }, ...recent })
          .then((rows) => rows.map((r) => ({ id: r.id, kind: "Project", label: r.projectName, sub: `Project ${r.projectNumber}`, href: `/operational/projects/${r.id}`, status: statusInfo("Project", r.status) }))),
        prisma.workOrder.findMany({ where: { ...live, OR: [{ orderNumber: like }, { title: like }] }, select: { id: true, orderNumber: true, title: true, status: true }, ...recent })
          .then((rows) => rows.map((r) => ({ id: r.id, kind: "Work order", label: r.orderNumber, sub: r.title ? `Work order, ${r.title}` : "Work order", href: `/operational/work-orders/${r.id}`, status: statusInfo("WorkOrder", r.status) }))),
      );
    }
    if (may("hr")) {
      jobs.push(
        prisma.employee.findMany({ where: { ...live, OR: [{ name: like }, { employeeNumber: like }] }, select: { id: true, name: true, employeeNumber: true, position: true }, orderBy: { name: "asc" }, take: EACH })
          .then((rows) => rows.map((r) => ({ id: r.id, kind: "Employee", label: r.name, sub: r.position ? `${r.position}, ${r.employeeNumber}` : r.employeeNumber, href: `/hr/employees/${r.id}` }))),
      );
    }

    // A match on the number itself outranks one on the customer or vendor name.
    const needle = q.toLowerCase();
    const rank = (h: SearchHit) => (h.label.toLowerCase().startsWith(needle) ? 0 : h.label.toLowerCase().includes(needle) ? 1 : 2);
    const hits = (await Promise.all(jobs)).flat().map((h, i) => ({ h, i }));
    hits.sort((a, b) => rank(a.h) - rank(b.h) || a.i - b.i);
    return NextResponse.json(hits.slice(0, MAX).map((x) => x.h));
  } catch (error) {
    console.error("GET /api/search error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
