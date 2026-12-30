import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { nextNumber } from "@/lib/document-number";
import { thisYear } from "@/lib/due";
import { guard } from "@/lib/rbac";
import { rfqLines } from "@/lib/rfq-items";

export async function GET(req: NextRequest) {
  try {
    { const denied = await guard(["sales"], "view"); if (denied) return denied; }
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

    const rfqs = await prisma.rFQ.findMany({
      where: {
        companyId: { in: companyIds },
        deletedAt: null,
      },
      include: {
        customer: { select: { id: true, name: true } },
      },
      orderBy: [{ createdAt: "desc" }, { number: "desc" }],
    });

    return NextResponse.json(rfqs);
  } catch (error) {
    console.error("GET /api/rfqs error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    { const denied = await guard(["sales"], "edit"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { companyId, customerId, title, description, requestDate, targetDate, notes, items } = body;

    if (!companyId || !customerId || !requestDate) {
      return NextResponse.json(
        { error: "companyId, customerId, and requestDate are required" },
        { status: 400 }
      );
    }

    const membership = await prisma.userMembership
      .findFirst({ where: { userId: session.user.id, companyId } })
      .catch(() => null);

    if (!membership) {
      return NextResponse.json({ error: "No access to this company" }, { status: 403 });
    }

    const earlier = await prisma.rFQ.count({ where: { companyId, createdAt: { gte: new Date(`${thisYear()}-01-01T00:00:00+07:00`) } } });
    const number = await nextNumber(prisma, "RFQ", companyId, { after: earlier });

    const rfq = await prisma.rFQ.create({
      data: {
        companyId,
        customerId,
        number,
        title,
        description,
        requestDate: new Date(requestDate),
        targetDate: targetDate ? new Date(targetDate) : null,
        notes,
        status: "draft",
        createdBy: session.user.email,
        items: { create: rfqLines(items ?? []) },
      },
      include: { customer: true },
    });

    return NextResponse.json(rfq, { status: 201 });
  } catch (error) {
    console.error("POST /api/rfqs error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
