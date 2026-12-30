import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getAccess, guard } from "@/lib/rbac";
import { userHasCompanyAccess } from "@/lib/company-access";
import { isNumberTaken, nextHandoverNumber, withNextNumber } from "@/lib/document-number";
import { checkOrder, HandoverError, handoverInput } from "@/lib/handover-input";

export async function GET() {
  try {
    { const denied = await guard(["sales", "operational"], "view"); if (denied) return denied; }
    const access = await getAccess();
    const companyIds = (await prisma.userMembership.findMany({ where: { userId: access!.userId, isActive: true }, select: { companyId: true } })).map((m) => m.companyId);
    if (!companyIds.length) return NextResponse.json({ error: "No company access" }, { status: 403 });
    return NextResponse.json(await prisma.workHandover.findMany({
      where: { companyId: { in: companyIds }, deletedAt: null },
      include: { salesOrder: { select: { soNumber: true, poNumber: true, customer: { select: { name: true } } } } },
      orderBy: [{ handoverDate: "desc" }, { number: "desc" }],
    }));
  } catch (error) {
    console.error("GET /api/handovers error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    { const denied = await guard(["sales", "operational"], "edit"); if (denied) return denied; }
    const access = await getAccess();
    const body = await req.json();
    const { companyId, soId } = body;
    if (!companyId || !(await userHasCompanyAccess(prisma, access!.userId, companyId))) return NextResponse.json({ error: "No access" }, { status: 403 });
    if (!soId) return NextResponse.json({ error: "Choose the Sales Order this work belongs to." }, { status: 400 });

    const typed = typeof body.number === "string" ? body.number.trim() : "";
    const save = () => prisma.$transaction(async (tx) => {
      const input = handoverInput(body, await checkOrder(tx, companyId, soId));
      return tx.workHandover.create({
        data: { ...input, companyId, soId, number: typed || (await nextHandoverNumber(tx, companyId, input.handoverDate)), createdBy: access!.email },
      });
    }, { timeout: 30000, maxWait: 10000 });
    return NextResponse.json(typed ? await save() : await withNextNumber(save), { status: 201 });
  } catch (error) {
    if (error instanceof HandoverError) return NextResponse.json({ error: error.message }, { status: 400 });
    if (isNumberTaken(error)) return NextResponse.json({ error: "Another BASTP already uses this number." }, { status: 400 });
    console.error("POST /api/handovers error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
