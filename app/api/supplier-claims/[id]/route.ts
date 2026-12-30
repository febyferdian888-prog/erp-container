import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { guard } from "@/lib/rbac";
import { userHasCompanyAccess } from "@/lib/company-access";
import { closeShort } from "@/lib/goods-receipt";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    { const denied = await guard(["purchasing"], "edit"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || !session.user.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { action, note } = (await req.json()) as { action?: string; note?: string };
    const text = (note ?? "").trim().slice(0, 500);

    const before = await prisma.supplierClaim.findUnique({ where: { id }, include: { goodsReceipt: { select: { poId: true } } } });
    if (!before || !(await userHasCompanyAccess(prisma, session.user.id, before.companyId))) {
      return NextResponse.json({ error: "Claim not found" }, { status: 404 });
    }
    const open = before.status === "open" || before.status === "returned";
    if (!open) return NextResponse.json({ error: "This claim is already closed." }, { status: 400 });

    // Purchasing sends the goods back, then the vendor either replaces them (the next goods
    // receipt settles the claim by itself), credits them, or refuses the claim.
    if (action === "return") {
      const claim = await prisma.supplierClaim.update({ where: { id }, data: { status: "returned", returnedAt: new Date(), returnReference: text || null } });
      return NextResponse.json(claim);
    }
    if (action !== "credit" && action !== "refuse") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    if (text.length < 5) return NextResponse.json({ error: "Write what was agreed with the vendor (at least 5 characters)." }, { status: 400 });

    const claim = await prisma.$transaction(async (tx) => {
      const done = await tx.supplierClaim.update({
        where: { id },
        data: { status: action === "credit" ? "resolved" : "rejected", outcome: action === "credit" ? "credited" : null, resolutionNotes: text, resolvedAt: new Date() },
      });
      await closeShort(tx, before.goodsReceipt.poId);
      return done;
    });

    return NextResponse.json(claim);
  } catch (error) {
    console.error("PUT /api/supplier-claims/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
