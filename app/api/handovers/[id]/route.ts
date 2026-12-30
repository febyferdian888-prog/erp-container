import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getAccess, guard } from "@/lib/rbac";
import { userHasCompanyAccess } from "@/lib/company-access";
import { isNumberTaken } from "@/lib/document-number";
import { checkOrder, HandoverError, handoverInput } from "@/lib/handover-input";
import { billed } from "@/lib/order-billing";
import { recalcSalesOrderStatus } from "@/lib/workflow";

type Context = { params: Promise<{ id: string }> };

/** The BASTP when the caller may see or change it, or the answer that refuses. */
async function open(params: Context["params"], level: "view" | "edit") {
  const denied = await guard(["sales", "operational"], level);
  if (denied) return { denied };
  const access = await getAccess();
  const { id } = await params;
  const handover = await prisma.workHandover.findFirst({
    where: { id, deletedAt: null },
    include: { salesOrder: { select: { id: true, soNumber: true, poNumber: true, poDate: true, billing: true, spmkNumber: true, spmkDate: true, customer: { select: { name: true } } } } },
  });
  if (!handover || !(await userHasCompanyAccess(prisma, access!.userId, handover.companyId))) return { denied: NextResponse.json({ error: "BASTP not found" }, { status: 404 }) };
  return { handover };
}

export async function GET(_req: NextRequest, { params }: Context) {
  try {
    const { denied, handover } = await open(params, "view");
    return denied ?? NextResponse.json(handover);
  } catch (error) {
    console.error("GET /api/handovers/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: Context) {
  try {
    const { denied, handover } = await open(params, "edit");
    if (denied) return denied;
    const body = await req.json();
    // What the customer signed stays as it was; only the internal note can still change.
    if (handover.status !== "draft") {
      return NextResponse.json(await prisma.workHandover.update({ where: { id: handover.id }, data: { notes: typeof body.notes === "string" ? body.notes.trim() || null : undefined } }));
    }
    const saved = await prisma.$transaction(async (tx) => {
      const input = handoverInput(body, await checkOrder(tx, handover.companyId, handover.soId, handover.id));
      const number = typeof body.number === "string" ? body.number.trim() : handover.number;
      if (!number) throw new HandoverError("Enter the BASTP number.");
      return tx.workHandover.update({ where: { id: handover.id }, data: { ...input, number } });
    }, { timeout: 30000, maxWait: 10000 });
    return NextResponse.json(saved);
  } catch (error) {
    if (error instanceof HandoverError) return NextResponse.json({ error: error.message }, { status: 400 });
    if (isNumberTaken(error)) return NextResponse.json({ error: "Another BASTP already uses this number." }, { status: 400 });
    console.error("PUT /api/handovers/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: Context) {
  try {
    const { denied, handover } = await open(params, "edit");
    if (denied) return denied;
    if (handover.status === "signed" && (await billed(prisma, handover.soId))) {
      return NextResponse.json({ error: "This order has already been invoiced, so its BASTP can no longer be deleted." }, { status: 400 });
    }
    await prisma.$transaction(async (tx) => {
      await tx.workHandover.update({ where: { id: handover.id }, data: { deletedAt: new Date() } });
      await recalcSalesOrderStatus(tx, handover.soId);
    }, { timeout: 30000, maxWait: 10000 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/handovers/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
