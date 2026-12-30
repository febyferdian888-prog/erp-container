import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getAccess, guard } from "@/lib/rbac";
import { userHasCompanyAccess } from "@/lib/company-access";
import { checkOrder, HandoverError } from "@/lib/handover-input";
import { billed } from "@/lib/order-billing";
import { recalcSalesOrderStatus } from "@/lib/workflow";

/** From each stage, where a BASTP may go next. */
const MOVES: Record<string, string[]> = { draft: ["signed", "cancelled"], signed: ["draft"], cancelled: ["draft"] };

/** The customer's signature opens the invoice; taking it back closes the invoice again. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const refuse = (error: string, status = 400) => NextResponse.json({ error }, { status });
  try {
    { const denied = await guard(["sales", "operational"], "edit"); if (denied) return denied; }
    const access = await getAccess();
    const { id } = await params;
    const { to, receivedByName, receivedAt } = (await req.json()) as { to?: string; receivedByName?: string; receivedAt?: string };
    const handover = await prisma.workHandover.findFirst({ where: { id, deletedAt: null } });
    if (!handover || !(await userHasCompanyAccess(prisma, access!.userId, handover.companyId))) return refuse("BASTP not found", 404);

    const signer = (receivedByName ?? handover.receivedByName ?? "").trim();
    const signedOn = new Date(receivedAt ?? "");
    if (to === "signed") {
      if (!signer) return refuse("Enter who signed the BASTP at the customer.");
      if (Number.isNaN(signedOn.getTime())) return refuse("Enter the date the customer signed the BASTP.");
      if (signedOn.getTime() > Date.now() + 86_400_000) return refuse("The date the customer signed cannot be in the future.");
    }

    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "sales_orders" WHERE "id" = ${handover.soId} FOR UPDATE`;
      const now = await tx.workHandover.findUniqueOrThrow({ where: { id }, select: { status: true } });
      if (!to || !MOVES[now.status]?.includes(to)) throw new HandoverError("This BASTP has already moved to another stage. Reload the page.");
      if (now.status === "signed" && (await billed(tx, handover.soId))) throw new HandoverError("This order has already been invoiced, so the signature on its BASTP can no longer be taken back.");
      if (to === "signed" || now.status === "cancelled") await checkOrder(tx, handover.companyId, handover.soId, id);
      await tx.workHandover.update({ where: { id }, data: { status: to, ...(to === "signed" ? { receivedByName: signer, receivedAt: signedOn } : { receivedAt: null }) } });
      await recalcSalesOrderStatus(tx, handover.soId);
    }, { timeout: 30000, maxWait: 10000 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof HandoverError) return refuse(error.message);
    console.error("POST /api/handovers/[id]/move error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
