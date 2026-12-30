import { prisma } from "@/lib/db";
import { NextResponse } from "next/server";
import { getAccess, guard } from "@/lib/rbac";
import { loadBilling } from "@/lib/order-billing";
import { loadOrderStock } from "@/lib/stock-check";

/** Everything waiting for Warehouse: what to request, what can leave, what has to be signed, what runs low. */
export async function GET() {
  try {
    { const denied = await guard(["warehouse"], "view"); if (denied) return denied; }
    const access = await getAccess();
    const companyIds = (await prisma.userMembership.findMany({ where: { userId: access!.userId, isActive: true }, select: { companyId: true } })).map((m) => m.companyId);
    if (!companyIds.length) return NextResponse.json({ error: "No company access" }, { status: 403 });

    const [stocks, deliveries, shelves] = await Promise.all([
      Promise.all(companyIds.map((id) => loadOrderStock(prisma, id))),
      prisma.delivery.findMany({
        where: { companyId: { in: companyIds }, deletedAt: null, flow: { not: null }, status: { in: ["draft", "in_transit", "delivered"] } },
        select: {
          id: true, deliveryNumber: true, deliveryDate: true, issuedAt: true, status: true, soId: true, driverName: true,
          customer: { select: { name: true } }, salesOrder: { select: { soNumber: true } },
          items: { select: { soItemId: true, description: true, quantity: true, unit: true } },
        },
        orderBy: { deliveryDate: "asc" },
      }),
      prisma.stock.findMany({
        where: { warehouse: { companyId: { in: companyIds }, deletedAt: null }, minimumStock: { gt: 0 }, product: { deletedAt: null } },
        select: { id: true, quantity: true, minimumStock: true, warehouse: { select: { name: true } }, product: { select: { id: true, sku: true, name: true, unit: { select: { code: true } } } } },
      }),
    ]);

    const stock = Object.assign({}, ...stocks) as Awaited<ReturnType<typeof loadOrderStock>>;
    const orders = await prisma.salesOrder.findMany({
      where: { id: { in: Object.keys(stock) }, status: { not: "draft" } },
      select: { id: true, soNumber: true, deliveryDate: true, customer: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    });
    const billing = await loadBilling(prisma, orders.map((o) => o.id));
    const drafted = (lineId: string) => deliveries.filter((d) => d.status === "draft").flatMap((d) => d.items).filter((i) => i.soItemId === lineId).reduce((sum, i) => sum + Number(i.quantity), 0);
    const pick = (of: (l: (typeof stock)[string]["lines"][number]) => number) =>
      orders.map((o) => ({ ...o, lines: stock[o.id].lines.map((l) => ({ id: l.id, partNumber: l.partNumber, description: l.description, unit: l.unit, quantity: of(l) })).filter((l) => l.quantity > 0) })).filter((o) => o.lines.length);

    const inStock = pick((l) => l.ready - drafted(l.id));
    return NextResponse.json({
      request: pick((l) => l.short),
      ready: inStock.filter((o) => !billing[o.id].hold),
      held: inStock.filter((o) => billing[o.id].hold).map((o) => ({ ...o, hold: billing[o.id].hold!.what })),
      deliveries: deliveries.map((d) => ({ ...d, items: d.items.map((i) => ({ ...i, quantity: Number(i.quantity) })) })),
      low: shelves.filter((s) => Number(s.quantity) <= Number(s.minimumStock)).map((s) => ({ ...s, quantity: Number(s.quantity), minimumStock: Number(s.minimumStock) })),
    });
  } catch (error) {
    console.error("GET /api/warehouse/work error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
