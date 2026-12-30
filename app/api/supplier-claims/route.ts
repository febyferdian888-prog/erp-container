import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { guard } from "@/lib/rbac";

export async function GET(req: NextRequest) {
  try {
    { const denied = await guard(["warehouse", "purchasing"], "view"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      include: { memberships: true },
    });
    if (!user?.memberships.length) {
      return NextResponse.json({ error: "No company access" }, { status: 403 });
    }
    const companyIds = user.memberships.map((m) => m.companyId);

    const claims = await prisma.supplierClaim.findMany({
      where: { companyId: { in: companyIds }, goodsReceipt: { deletedAt: null } },
      include: {
        supplier: { select: { name: true } },
        goodsReceipt: {
          select: {
            id: true, receiptNumber: true, receiptDate: true,
            purchaseOrder: { select: { id: true, poNumber: true, items: { select: { id: true, description: true } } } },
            items: { where: { OR: [{ rejectedQty: { gt: 0 } }, { condition: { not: "good" } }] }, select: { id: true, poItemId: true, quantity: true, rejectedQty: true, unit: true, notes: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(
      claims.map(({ goodsReceipt, ...claim }) => ({
        ...claim,
        receipt: { id: goodsReceipt.id, number: goodsReceipt.receiptNumber, date: goodsReceipt.receiptDate },
        order: { id: goodsReceipt.purchaseOrder.id, number: goodsReceipt.purchaseOrder.poNumber },
        items: goodsReceipt.items.map((i) => ({
          id: i.id,
          description: goodsReceipt.purchaseOrder.items.find((line) => line.id === i.poItemId)?.description ?? "Unnamed item",
          quantity: Number(i.rejectedQty) || Number(i.quantity),
          unit: i.unit,
          notes: i.notes,
        })),
      }))
    );
  } catch (error) {
    console.error("GET /api/supplier-claims error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
