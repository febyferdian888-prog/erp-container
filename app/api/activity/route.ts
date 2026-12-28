import { NextRequest, NextResponse } from "next/server";
import { describeActivity, HISTORY_AREA } from "@/lib/activity";
import { entityCompanyId, userHasCompanyAccess } from "@/lib/company-access";
import { prisma } from "@/lib/db";
import { getAccess, guard } from "@/lib/rbac";

/** History of one record, for people who may open that record. */
export async function GET(req: NextRequest) {
  try {
    const params = new URL(req.url).searchParams;
    const type = params.get("type") ?? "";
    const id = params.get("id") ?? "";
    const area = HISTORY_AREA[type];
    if (!area || !id) return NextResponse.json({ error: "This data type has no history" }, { status: 400 });

    const denied = await guard(area, "view");
    if (denied) return denied;
    const access = await getAccess();
    const companyId = await entityCompanyId(prisma, type, id);
    if (!access || !companyId || !(await userHasCompanyAccess(prisma, access.userId, companyId))) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const rows = await prisma.auditLog.findMany({
      where: { entityType: type, entityId: id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, action: true, oldValue: true, newValue: true, description: true, actorLabel: true, createdAt: true, user: { select: { name: true, email: true } } },
    });
    return NextResponse.json(rows.map((row) => describeActivity(type, row)));
  } catch (error) {
    console.error("GET /api/activity error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
