import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getAccess, guard } from "@/lib/rbac";
import { userHasCompanyAccess } from "@/lib/company-access";
import { EXCEPTION_ROLES, isRule, RULES, type FlowState, type Lock } from "@/lib/flow";
import { loadBilling } from "@/lib/order-billing";
import type { InvoiceKind } from "@/lib/billing";
import { goodsLock, invoicingLock, moneyLock, orderLock, paymentLock, purchaseLock, stockLock } from "@/lib/flow-gate";

const NONE: FlowState = { applies: false, locks: [], later: [], exceptions: [] };

/** Company, age, open locks, and the records whose exceptions belong on this page. */
async function inspect(type: string, id: string): Promise<{ companyId: string; flow: number | null; on: string[]; locks: (Lock | null)[]; later?: (Lock | null)[] } | null> {
  if (type === "SalesOrder") {
    const so = await prisma.salesOrder.findFirst({ where: { id, deletedAt: null }, select: { id: true, companyId: true, flow: true, quotationId: true, status: true } });
    if (!so) return null;
    const current = so.flow !== null && so.status !== "cancelled";
    const ahead = current && so.status !== "draft";
    const invoiced = ahead && (await loadBilling(prisma, [id]))[id].closed;
    return {
      companyId: so.companyId, flow: so.flow, on: [so.id],
      locks: so.status === "draft" ? [await orderLock(prisma, so)] : [],
      later: ahead ? [await stockLock(prisma, so), await moneyLock(prisma, id), invoiced ? null : await invoicingLock(prisma, id, "final")] : [],
    };
  }
  if (type === "PurchaseOrder") {
    const po = await prisma.purchaseOrder.findFirst({ where: { id, deletedAt: null }, select: { id: true, companyId: true, flow: true, prId: true, status: true } });
    if (!po) return null;
    return { companyId: po.companyId, flow: po.flow, on: [po.id], locks: po.status === "draft" ? [await purchaseLock(prisma, po)] : [] };
  }
  if (type === "Delivery") {
    const d = await prisma.delivery.findFirst({ where: { id, deletedAt: null }, select: { id: true, companyId: true, flow: true, soId: true, status: true, items: { select: { soItemId: true, quantity: true } } } });
    if (!d) return null;
    return { companyId: d.companyId, flow: d.flow, on: d.soId ? [d.soId] : [], locks: d.flow !== null && d.status === "draft" ? [await moneyLock(prisma, d.soId), await goodsLock(prisma, d, d.items)] : [] };
  }
  if (type === "Invoice") {
    const inv = await prisma.invoice.findFirst({ where: { id, deletedAt: null }, select: { id: true, companyId: true, flow: true, soId: true, invoiceNumber: true, kind: true, validatedAt: true, status: true } });
    if (!inv) return null;
    const locks = inv.flow === null ? [] : inv.status === "draft" ? [await invoicingLock(prisma, inv.soId, inv.kind as InvoiceKind)] : ["sent", "partial_paid", "overdue"].includes(inv.status) ? [await paymentLock(prisma, inv)] : [];
    return { companyId: inv.companyId, flow: inv.flow, on: inv.soId ? [inv.id, inv.soId] : [inv.id], locks };
  }
  return null;
}

/** Which steps of a document are closed right now, and which were opened by hand. */
export async function GET(req: NextRequest) {
  try {
    { const denied = await guard(["sales", "purchasing", "warehouse", "finance"], "view"); if (denied) return denied; }
    const access = await getAccess();
    const type = req.nextUrl.searchParams.get("type") ?? "";
    const id = req.nextUrl.searchParams.get("id") ?? "";
    const seen = await inspect(type, id);
    if (!seen || !access || !(await userHasCompanyAccess(prisma, access.userId, seen.companyId))) return NextResponse.json(NONE);
    const rows = await prisma.stageException.findMany({ where: { referenceId: { in: seen.on } }, orderBy: { createdAt: "asc" } });
    const state: FlowState = {
      applies: seen.flow !== null,
      locks: seen.locks.filter((l): l is Lock => l !== null),
      later: (seen.later ?? []).filter((l): l is Lock => l !== null),
      exceptions: rows.flatMap((r) => (isRule(r.rule) ? [{ rule: r.rule, reason: r.reason, createdBy: r.createdBy, createdAt: r.createdAt.toISOString() }] : [])),
    };
    return NextResponse.json(state);
  } catch (error) {
    console.error("GET /api/flow error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/** An Owner or Admin opens one step for one document, with the reason on record. */
export async function POST(req: NextRequest) {
  try {
    const access = await getAccess();
    if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!access.roles.some((r) => EXCEPTION_ROLES.includes(r))) {
      return NextResponse.json({ error: "Only an Owner or Admin can allow an exception" }, { status: 403 });
    }
    const { rule, id, reason } = await req.json();
    const text = typeof reason === "string" ? reason.trim() : "";
    if (!isRule(rule) || typeof id !== "string") return NextResponse.json({ error: "Unknown rule" }, { status: 400 });
    if (text.length < 5) return NextResponse.json({ error: "Write the reason for the exception (at least 5 characters)" }, { status: 400 });

    const { type } = RULES[rule];
    const seen = await inspect(type, id);
    if (!seen || !(await userHasCompanyAccess(prisma, access.userId, seen.companyId))) {
      return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }
    if (seen.flow === null) return NextResponse.json({ error: "This document is from before the current process, so nothing on it is locked." }, { status: 400 });
    const before = await prisma.stageException.findUnique({ where: { referenceType_referenceId_rule: { referenceType: type, referenceId: id, rule } } });
    if (!before) {
      await prisma.stageException.create({ data: { companyId: seen.companyId, referenceType: type, referenceId: id, rule, reason: text.slice(0, 500), createdBy: access.email } });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("POST /api/flow error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
