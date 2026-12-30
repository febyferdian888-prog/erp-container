import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { withPartNumbers } from "@/lib/part-registry";
import { getAccess, guard } from "@/lib/rbac";
import { userHasCompanyAccess } from "@/lib/company-access";
import { RequestError, requestLines } from "@/lib/purchase-request";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    { const denied = await guard(["warehouse", "purchasing"], "view"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const purchaseRequest = await prisma.purchaseRequest.findUnique({
      where: { id },
      include: {
        project: { select: { id: true, projectName: true } },
        items: { orderBy: { lineNumber: "asc" } },
        salesOrder: { select: { id: true, soNumber: true, customer: { select: { name: true } } } },
        purchaseOrders: { where: { deletedAt: null }, select: { id: true, poNumber: true } },
      },
    });

    if (!purchaseRequest) {
      return NextResponse.json({ error: "Purchase request not found" }, { status: 404 });
    }

    return NextResponse.json({ ...purchaseRequest, items: await withPartNumbers(prisma, purchaseRequest.items) });
  } catch (error) {
    console.error("GET /api/purchase-requests/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

const refuse = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** The request when this user may change it, with the POs already made from it. */
async function editable(id: string) {
  const access = await getAccess();
  const pr = await prisma.purchaseRequest.findFirst({
    where: { id, deletedAt: null },
    include: { purchaseOrders: { where: { deletedAt: null, status: { not: "cancelled" } }, select: { poNumber: true } } },
  });
  return pr && access && (await userHasCompanyAccess(prisma, access.userId, pr.companyId)) ? pr : null;
}

const STATUSES = ["draft", "approved", "cancelled"];

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    { const denied = await guard(["warehouse"], "edit"); if (denied) return denied; }
    const { id } = await params;
    const pr = await editable(id);
    if (!pr) return refuse("Purchase request not found", 404);

    const { projectId, requestDate, requiredDate, requestedBy, department, status, notes, items } = await req.json();
    const orders = pr.purchaseOrders.map((p) => p.poNumber).join(", ");
    if (status && status !== pr.status) {
      if (!STATUSES.includes(status)) return refuse("Unknown status");
      if (orders) return refuse(`Purchasing already made ${orders} from this request. Change or cancel the PO instead.`);
    }
    if (items && orders) return refuse(`Purchasing already made ${orders} from this request, so its items can no longer be changed.`);

    const lines = items ? await requestLines(prisma, pr.companyId, pr.soId, items) : null;
    const purchaseRequest = await prisma.purchaseRequest.update({
      where: { id },
      data: {
        projectId: projectId === undefined ? undefined : projectId || null,
        requestDate: requestDate ? new Date(requestDate) : undefined,
        requiredDate: requiredDate === undefined ? undefined : requiredDate ? new Date(requiredDate) : null,
        requestedBy,
        department,
        status,
        notes,
        ...(lines ? { items: { deleteMany: {}, create: lines } } : {}),
      },
      include: { items: true },
    });

    return NextResponse.json(purchaseRequest);
  } catch (error) {
    if (error instanceof RequestError) return refuse(error.message);
    console.error("PUT /api/purchase-requests/[id] error:", error);
    return refuse("Internal server error", 500);
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    { const denied = await guard(["warehouse"], "edit"); if (denied) return denied; }
    const { id } = await params;
    const pr = await editable(id);
    if (!pr) return refuse("Purchase request not found", 404);
    if (pr.purchaseOrders.length) return refuse(`Purchasing already made ${pr.purchaseOrders.map((p) => p.poNumber).join(", ")} from this request, so it cannot be deleted.`);
    await prisma.purchaseRequest.update({ where: { id }, data: { deletedAt: new Date() } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/purchase-requests/[id] error:", error);
    return refuse("Internal server error", 500);
  }
}
