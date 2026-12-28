import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getAccess, guard } from "@/lib/rbac";
import { loadSoCoverage } from "@/lib/so-procurement";

// ?ids=a,b -> the lines of those sales orders with what is still unbought. Quantities only, never selling prices.
export async function GET(req: NextRequest) {
  try {
    { const denied = await guard("any", "view"); if (denied) return denied; }
    const access = await getAccess();
    const ids = (new URL(req.url).searchParams.get("ids") ?? "").split(",").filter(Boolean).slice(0, 50);
    const orders = await prisma.salesOrder.findMany({
      where: { id: { in: ids }, deletedAt: null, company: { memberships: { some: { userId: access!.userId, isActive: true } } } },
      select: { id: true, soNumber: true, customer: { select: { name: true } } },
      orderBy: { soNumber: "asc" },
    });
    const coverage = await loadSoCoverage(prisma, orders.map((o) => o.id));
    return NextResponse.json(orders.map((o) => ({ ...o, items: coverage[o.id].items })));
  } catch (error) {
    console.error("GET /api/sales-orders/needs error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
