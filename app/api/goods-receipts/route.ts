import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { nextNumber } from "@/lib/document-number";
import { applyGoodsReceiptToStock, ensureAutoGoodsReceipt } from "@/lib/goods-receipt";
import { guard } from "@/lib/rbac";

export async function GET(req: NextRequest) {
  try {
    { const denied = await guard(["purchasing"], "view"); if (denied) return denied; }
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

    const companyIds = user.memberships.map((m: any) => m.companyId);

    const goodsReceipts = await prisma.goodsReceipt.findMany({
      where: {
        companyId: { in: companyIds },
        deletedAt: null,
      },
      include: {
        purchaseOrder: { select: { id: true, poNumber: true, supplier: { select: { name: true } } } },
        warehouse: { select: { id: true, code: true, name: true } },
        items: true,
      },
      orderBy: [{ createdAt: "desc" }, { receiptNumber: "desc" }],
    });

    return NextResponse.json(goodsReceipts);
  } catch (error) {
    console.error("GET /api/goods-receipts error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    { const denied = await guard(["purchasing"], "edit"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { companyId, poId, warehouseId, receiptDate, notes, items } = body;

    if (!companyId || !poId || !receiptDate || !items?.length) {
      return NextResponse.json(
        { error: "Choose a PO, enter the receipt date, and enter the quantity of at least one item." },
        { status: 400 }
      );
    }

    const pendingDraft = await prisma.goodsReceipt.findFirst({
      where: { poId, deletedAt: null, autoCreated: true, stockApplied: false },
      select: { receiptNumber: true },
    });
    if (pendingDraft) {
      return NextResponse.json(
        { error: `This PO already has draft receipt ${pendingDraft.receiptNumber} waiting to be confirmed. Confirm that draft instead of creating a new one.` },
        { status: 400 }
      );
    }

    const receiptNumber = await nextNumber(prisma, "GR", companyId);

    const goodsReceipt = await prisma.$transaction(async (tx) => {
      const gr = await tx.goodsReceipt.create({
        data: {
          companyId,
          poId,
          warehouseId: warehouseId || null,
          receiptNumber,
          receiptDate: new Date(receiptDate),
          // Its quantities are posted to stock below, so it is no longer a draft.
          status: "received",
          notes,
          createdBy: session.user.email,
          items: {
            create: items.map((item: any) => ({
              poItemId: item.poItemId || null,
              productId: item.productId || null,
              quantity: item.quantity,
              unit: item.unit,
              condition: item.condition || "good",
              notes: item.notes,
            })),
          },
        },
        include: { items: true },
      });

      await applyGoodsReceiptToStock(tx, { id: gr.id, poId, warehouseId: gr.warehouseId, receiptNumber }, gr.items, session.user!.email!);
      await ensureAutoGoodsReceipt(tx, poId, session.user!.email!);
      return gr;
    });

    return NextResponse.json(goodsReceipt, { status: 201 });
  } catch (error) {
    console.error("POST /api/goods-receipts error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
