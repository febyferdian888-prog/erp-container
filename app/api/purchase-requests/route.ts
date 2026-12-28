import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { nextNumber } from "@/lib/document-number";
import { withPartNumbers } from "@/lib/part-registry";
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

    const purchaseRequests = await prisma.purchaseRequest.findMany({
      where: {
        companyId: { in: companyIds },
        deletedAt: null,
      },
      include: {
        project: { select: { id: true, projectName: true } },
        items: { orderBy: { lineNumber: "asc" } },
        purchaseOrders: { where: { deletedAt: null }, select: { id: true, poNumber: true } },
      },
      orderBy: [{ createdAt: "desc" }, { requestNumber: "desc" }],
    });

    const items = await withPartNumbers(prisma, purchaseRequests.flatMap((r) => r.items));
    return NextResponse.json(purchaseRequests.map((r) => ({ ...r, items: items.filter((i) => i.prId === r.id) })));
  } catch (error) {
    console.error("GET /api/purchase-requests error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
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
    const {
      companyId,
      projectId,
      requestDate,
      requiredDate,
      requestedBy,
      department,
      notes,
      items,
    } = body;

    if (!companyId || !requestDate || !items?.length) {
      return NextResponse.json(
        { error: "Enter the request date and at least one item." },
        { status: 400 }
      );
    }

    const requestNumber = await nextNumber(prisma, "PR", companyId);

    const purchaseRequest = await prisma.purchaseRequest.create({
      data: {
        companyId,
        projectId: projectId || null,
        requestNumber,
        requestDate: new Date(requestDate),
        requiredDate: requiredDate ? new Date(requiredDate) : null,
        requestedBy,
        department,
        notes,
        createdBy: session.user.email,
        items: {
          create: items.map((item: any, index: number) => ({
            productId: item.productId || null,
            lineNumber: index + 1,
            description: item.description,
            quantity: item.quantity,
            unit: item.unit,
            estimatedPrice: item.estimatedPrice || 0,
            notes: item.notes,
          })),
        },
      },
      include: { items: true },
    });

    return NextResponse.json(purchaseRequest, { status: 201 });
  } catch (error) {
    console.error("POST /api/purchase-requests error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
