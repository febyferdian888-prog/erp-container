import { NextRequest, NextResponse } from "next/server";
import { describeLog } from "@/lib/activity";
import { entityCompanyId } from "@/lib/company-access";
import { prisma } from "@/lib/db";
import { getAccess, guard } from "@/lib/rbac";

const DAY = 86_400_000;

export async function GET(req: NextRequest) {
  try {
    const denied = await guard(["admin"], "view");
    if (denied) return denied;
    const access = await getAccess();
    if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const params = new URL(req.url).searchParams;
    const entityType = params.get("entityType");
    const action = params.get("action");
    const q = params.get("q");
    const from = params.get("from");
    const to = params.get("to");
    const offset = Math.max(0, Number(params.get("offset")) || 0);
    const limit = Math.min(Math.max(1, Number(params.get("limit")) || 50), 200);

    const where = {
      ...(entityType ? { entityType } : {}),
      ...(action ? { action } : {}),
      ...(q ? { description: { contains: q, mode: "insensitive" as const } } : {}),
      ...(from || to ? { createdAt: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lt: new Date(new Date(to).getTime() + DAY) } : {}) } } : {}),
    };

    const mine = (await prisma.userMembership.findMany({ where: { userId: access.userId, isActive: true }, select: { companyId: true } })).map((m) => m.companyId);
    const [rows, total, elsewhere] = await Promise.all([
      prisma.auditLog.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: offset, take: limit, include: { user: { select: { name: true, email: true } } } }),
      prisma.auditLog.count({ where }),
      prisma.company.count({ where: { id: { notIn: mine } } }),
    ]);

    const visible = elsewhere ? await ofCompanies(rows, mine) : rows;
    const ids = visible.flatMap((r) => [r.oldValue, r.newValue]).flatMap((json) => json?.match(/"(?:roleId|userId)":"([^"]+)"/g) ?? []).map((pair) => pair.split('"')[3]);
    const [people, roles] = ids.length
      ? await Promise.all([prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true } }), prisma.role.findMany({ select: { id: true, name: true } })])
      : [[], []];
    const seats = visible.filter((r) => r.entityType === "UserMembership").map((r) => r.entityId);
    const members = seats.length ? await prisma.userMembership.findMany({ where: { id: { in: seats } }, select: { id: true, user: { select: { name: true, email: true } } } }) : [];
    const names = new Map([
      ...people.map((p) => [p.id, p.name || p.email] as const),
      ...roles.map((r) => [r.id, r.name] as const),
      ...members.map((m) => [m.id, m.user.name || m.user.email] as const),
    ]);

    return NextResponse.json({ total, rows: visible.map((r) => describeLog(r, names)) });
  } catch (error) {
    console.error("GET /api/audit-logs error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/** Keeps rows of these companies. Exports and deleted records no longer lead to one, so those follow the person who did it. */
async function ofCompanies<T extends { entityType: string; entityId: string; userId: string | null }>(rows: T[], companies: string[]) {
  const colleagues = new Set((await prisma.userMembership.findMany({ where: { companyId: { in: companies } }, select: { userId: true } })).map((m) => m.userId));
  const owners = await Promise.all(rows.map((r) => entityCompanyId(prisma, r.entityType, r.entityId)));
  return rows.filter((r, i) => (owners[i] ? companies.includes(owners[i]) : !!r.userId && colleagues.has(r.userId)));
}
