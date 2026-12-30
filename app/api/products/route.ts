import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { guard } from "@/lib/rbac";

export async function GET(req: NextRequest) {
  try {
    { const denied = await guard("any", "view"); if (denied) return denied; }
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

    const products = await prisma.product.findMany({
      where: {
        companyId: { in: companyIds },
        deletedAt: null,
      },
      include: {
        unit: true,
        category: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(products);
  } catch (error) {
    console.error("GET /api/products error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    { const denied = await guard(["warehouse", "purchasing", "operational"], "edit"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { companyId, sku, name, description, unitId, categoryId, standardPrice, itemType, brand, classification, interchange } = body;

    const existing = await prisma.product.findUnique({
      where: { companyId_sku: { companyId, sku } },
    });

    if (existing) {
      return NextResponse.json({ error: existing.deletedAt ? `Part number ${sku} was used by a deleted product. Use another number.` : `Part number ${sku} is already registered as ${existing.name}.` }, { status: 400 });
    }

    const product = await prisma.product.create({
      data: {
        companyId,
        sku,
        name,
        description,
        unitId,
        categoryId,
        standardPrice: parseFloat(standardPrice) || 0,
        itemType: itemType === "service" ? "service" : "goods",
        brand: brand || null,
        classification: classification || null,
        interchange: interchange || null,
        isActive: true,
      },
      include: { unit: true, category: true },
    });

    return NextResponse.json(product, { status: 201 });
  } catch (error) {
    console.error("POST /api/products error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
