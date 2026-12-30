import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getAccess, guard } from "@/lib/rbac";
import { userHasCompanyAccess } from "@/lib/company-access";

/** Sets the minimum level of one stock item. Quantities change only through receipts, deliveries, and stock movements. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    { const denied = await guard(["warehouse"], "edit"); if (denied) return denied; }
    const access = await getAccess();
    const { id } = await params;
    const minimumStock = Number((await req.json()).minimumStock);
    const stock = await prisma.stock.findUnique({ where: { id }, select: { warehouse: { select: { companyId: true } } } });
    if (!stock || !access || !(await userHasCompanyAccess(prisma, access.userId, stock.warehouse.companyId))) return NextResponse.json({ error: "Stock item not found" }, { status: 404 });
    if (!Number.isFinite(minimumStock) || minimumStock < 0) return NextResponse.json({ error: "Enter a minimum level of zero or more." }, { status: 400 });
    await prisma.stock.update({ where: { id }, data: { minimumStock } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("PUT /api/stock/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
