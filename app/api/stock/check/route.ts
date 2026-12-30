import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getAccess, guard } from "@/lib/rbac";
import { loadOrderStock, onHandByPart } from "@/lib/stock-check";

/** Free stock per part number: what is on the shelves minus what confirmed orders already claim. */
export async function GET(req: NextRequest) {
  try {
    { const denied = await guard(["warehouse", "sales", "purchasing"], "view"); if (denied) return denied; }
    const access = await getAccess();
    const parts = req.nextUrl.searchParams.getAll("part").map((p) => p.trim()).filter(Boolean).slice(0, 200);
    const membership = access && (await prisma.userMembership.findFirst({ where: { userId: access.userId, isActive: true }, select: { companyId: true } }));
    if (!parts.length || !membership) return NextResponse.json({});

    const onHand = await onHandByPart(prisma, membership.companyId, parts);
    const orders = await loadOrderStock(prisma, membership.companyId);
    const out: Record<string, { onHand: number | null; free: number | null; service: boolean }> = {};
    for (const part of parts) {
      const id = part.toUpperCase();
      const have = onHand.get(id);
      if (have === undefined) { out[id] = { onHand: null, free: null, service: false }; continue; }
      if (have === Infinity) { out[id] = { onHand: null, free: null, service: true }; continue; }
      const claimed = Object.values(orders).filter((o) => !o.waived).flatMap((o) => o.lines).filter((l) => (l.partNumber ?? "").trim().toUpperCase() === id).reduce((sum, l) => sum + l.ready, 0);
      out[id] = { onHand: have, free: Math.max(0, have - claimed), service: false };
    }
    return NextResponse.json(out);
  } catch (error) {
    console.error("GET /api/stock/check error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
