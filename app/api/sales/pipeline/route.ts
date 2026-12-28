import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextResponse } from "next/server";
import { guard } from "@/lib/rbac";

const CLOSED_DAYS = 90;
const LOST = ["rejected", "expired", "cancelled"];

// Every deal still waiting for an answer: requests nobody has priced yet, and quotations that
// are being prepared or are with the customer. Quotations dated in the last 90 days that were
// already won or lost come along for context; the page keeps them out of the open totals.
export async function GET() {
  try {
    { const denied = await guard(["sales"], "view"); if (denied) return denied; }
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const memberships = await prisma.userMembership.findMany({ where: { userId: session.user.id, isActive: true }, select: { companyId: true } });
    if (!memberships.length) return NextResponse.json({ error: "Your account is not linked to any company yet. Ask an admin to add it." }, { status: 403 });
    const where = { companyId: { in: memberships.map((m) => m.companyId) }, deletedAt: null };
    const since = new Date(Date.now() - CLOSED_DAYS * 86_400_000);

    const [rfqs, quotations] = await Promise.all([
      prisma.rFQ.findMany({
        where: { ...where, status: { in: ["draft", "sent"] }, quotations: { none: { deletedAt: null, status: { notIn: LOST } } } },
        select: { id: true, number: true, targetDate: true, customer: { select: { name: true } } },
      }),
      prisma.quotation.findMany({
        where: { ...where, OR: [{ status: { in: ["draft", "sent"] } }, { status: { in: ["accepted", ...LOST] }, quotationDate: { gte: since } }] },
        select: {
          id: true, number: true, status: true, quotationDate: true, expiryDate: true, salesPic: true, probability: true,
          targetCloseDate: true, nextFollowUpAt: true, winLossReason: true,
          customer: { select: { name: true } },
          items: { select: { subtotal: true } },
        },
      }),
    ]);

    const deals = [
      ...rfqs.map((r) => ({
        id: r.id, stage: "rfq", number: r.number, customerName: r.customer.name, value: null, probability: null, salesPic: null,
        quotationDate: null, dueDate: r.targetDate, closeDate: null, followUpAt: null, reason: null,
      })),
      ...quotations.map((q) => ({
        id: q.id,
        stage: q.status === "accepted" ? "won" : LOST.includes(q.status) ? "lost" : q.status,
        number: q.number,
        customerName: q.customer.name,
        value: q.items.reduce((sum, i) => sum + Number(i.subtotal), 0),
        probability: q.probability,
        salesPic: q.salesPic,
        quotationDate: q.quotationDate,
        dueDate: q.expiryDate,
        closeDate: q.targetCloseDate,
        followUpAt: q.nextFollowUpAt,
        reason: q.winLossReason,
      })),
    ];
    // Earliest decision first, so the deal that needs attention tops its column.
    const time = (d: (typeof deals)[number]) => (d.closeDate ?? d.dueDate)?.getTime() ?? Infinity;
    deals.sort((a, b) => time(a) - time(b));

    return NextResponse.json(deals);
  } catch (error) {
    console.error("GET /api/sales/pipeline error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
