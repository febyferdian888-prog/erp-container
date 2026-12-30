import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { nextNumber } from "@/lib/document-number";
import { withPartNumbers } from "@/lib/part-registry";
import { getAccess, guard } from "@/lib/rbac";
import { userHasCompanyAccess } from "@/lib/company-access";
import { RequestError, requestLines } from "@/lib/purchase-request";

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

    const companyIds = user.memberships.map((m: any) => m.companyId);

    const purchaseRequests = await prisma.purchaseRequest.findMany({
      where: {
        companyId: { in: companyIds },
        deletedAt: null,
      },
      include: {
        project: { select: { id: true, projectName: true } },
        items: { orderBy: { lineNumber: "asc" } },
        salesOrder: { select: { id: true, soNumber: true, customer: { select: { name: true } } } },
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

/** Warehouse asks for goods; with `submit` the request goes straight to Purchasing. */
export async function POST(req: NextRequest) {
  try {
    { const denied = await guard(["warehouse"], "edit"); if (denied) return denied; }
    const access = await getAccess();
    const body = await req.json();
    const { companyId, projectId, soId, requestDate, requiredDate, requestedBy, department, notes, items, submit } = body;

    if (!companyId || !requestDate || !items?.length) {
      return NextResponse.json({ error: "Enter the request date and at least one item." }, { status: 400 });
    }
    if (!access || !(await userHasCompanyAccess(prisma, access.userId, companyId))) return NextResponse.json({ error: "No company access" }, { status: 403 });

    const lines = await requestLines(prisma, companyId, soId || null, items);
    const requestNumber = await nextNumber(prisma, "PR", companyId);
    const purchaseRequest = await prisma.purchaseRequest.create({
      data: {
        companyId,
        projectId: projectId || null,
        soId: soId || null,
        requestNumber,
        requestDate: new Date(requestDate),
        requiredDate: requiredDate ? new Date(requiredDate) : null,
        requestedBy,
        department,
        notes,
        status: submit ? "approved" : "draft",
        createdBy: access.email,
        items: { create: lines },
      },
      include: { items: true },
    });

    return NextResponse.json(purchaseRequest, { status: 201 });
  } catch (error) {
    if (error instanceof RequestError) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("POST /api/purchase-requests error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
