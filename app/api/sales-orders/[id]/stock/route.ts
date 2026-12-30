import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getAccess, guard } from "@/lib/rbac";
import { userHasCompanyAccess } from "@/lib/company-access";
import { loadOrderStock } from "@/lib/stock-check";

/** Stock check of one order: per line what is ready, on its way, and not asked for yet. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    { const denied = await guard(["warehouse", "sales", "purchasing"], "view"); if (denied) return denied; }
    const access = await getAccess();
    const { id } = await params;
    const so = await prisma.salesOrder.findFirst({ where: { id, deletedAt: null }, select: { companyId: true, flow: true } });
    if (!so || !access || !(await userHasCompanyAccess(prisma, access.userId, so.companyId))) return NextResponse.json({ error: "Sales order not found" }, { status: 404 });
    if (so.flow === null) return NextResponse.json({ applies: false, waived: false, lines: [] });

    const stock = (await loadOrderStock(prisma, so.companyId, [id]))[id];
    // Delivery orders still in draft have spoken for part of what is left.
    const drafts = await prisma.deliveryItem.findMany({ where: { delivery: { soId: id, deletedAt: null, status: "draft" } }, select: { soItemId: true, quantity: true } });
    return NextResponse.json({
      applies: true,
      waived: stock?.waived ?? false,
      lines: (stock?.lines ?? []).map((l) => ({ ...l, drafted: drafts.filter((d) => d.soItemId === l.id).reduce((sum, d) => sum + Number(d.quantity), 0) })),
    });
  } catch (error) {
    console.error("GET /api/sales-orders/[id]/stock error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
