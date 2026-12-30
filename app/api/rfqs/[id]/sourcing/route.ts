import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getAccess, guard } from "@/lib/rbac";
import { userHasCompanyAccess } from "@/lib/company-access";
import { nextNumber } from "@/lib/document-number";
import { onHandByPart } from "@/lib/stock-check";

const refuse = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function find(id: string) {
  const access = await getAccess();
  const rfq = await prisma.rFQ.findFirst({ where: { id, deletedAt: null }, include: { customer: { select: { name: true } }, items: { orderBy: { lineNumber: "asc" } } } });
  return rfq && access && (await userHasCompanyAccess(prisma, access.userId, rfq.companyId)) ? { rfq, access } : null;
}

const LIVE = { deletedAt: null, status: { not: "cancelled" } };

/** Vendor prices found for a customer RFQ, so Sales can price the quotation. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    { const denied = await guard(["sales", "purchasing"], "view"); if (denied) return denied; }
    const found = await find((await params).id);
    if (!found) return refuse("RFQ not found", 404);
    const lines = await prisma.priceInquiryItem.findMany({
      where: { rfqItemId: { in: found.rfq.items.map((i) => i.id) }, inquiry: LIVE },
      select: { rfqItemId: true, awardedSupplierId: true, inquiry: { select: { id: true, number: true, status: true } }, quotes: { select: { supplierId: true, unitPrice: true, leadTimeDays: true, supplier: { select: { name: true } } }, orderBy: { unitPrice: "asc" } } },
    });
    return NextResponse.json({
      inquiries: [...new Map(lines.map((l) => [l.inquiry.id, l.inquiry])).values()],
      items: lines.map((l) => {
        // The vendor Purchasing chose, or else the cheapest answer so far.
        const best = l.quotes.find((q) => q.supplierId === l.awardedSupplierId) ?? l.quotes.find((q) => Number(q.unitPrice) > 0);
        return { rfqItemId: l.rfqItemId, chosen: !!l.awardedSupplierId, vendor: best?.supplier.name ?? null, unitPrice: best ? Number(best.unitPrice) : null, leadTimeDays: best?.leadTimeDays ?? null };
      }),
    });
  } catch (error) {
    console.error("GET /api/rfqs/[id]/sourcing error:", error);
    return refuse("Internal server error", 500);
  }
}

/** Sales hands the items that are not in stock to Purchasing, who asks vendors for prices. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    { const denied = await guard(["sales", "purchasing"], "edit"); if (denied) return denied; }
    const found = await find((await params).id);
    if (!found) return refuse("RFQ not found", 404);
    const { rfq, access } = found;
    if (!rfq.items.length) return refuse("Enter the items the customer asked for first.");

    const [onHand, asked] = await Promise.all([
      onHandByPart(prisma, rfq.companyId, rfq.items.map((i) => i.partNumber)),
      prisma.priceInquiryItem.findMany({ where: { rfqItemId: { in: rfq.items.map((i) => i.id) }, inquiry: LIVE }, select: { rfqItemId: true } }),
    ]);
    const done = new Set(asked.map((a) => a.rfqItemId));
    const items = rfq.items.filter((i) => !done.has(i.id) && (onHand.get((i.partNumber ?? "").trim().toUpperCase()) ?? 0) < Number(i.quantity));
    if (!items.length) return refuse("Every item is in stock or already with Purchasing.");

    const number = await nextNumber(prisma, "PH", rfq.companyId);
    const inquiry = await prisma.priceInquiry.create({
      data: {
        companyId: rfq.companyId,
        number,
        title: `Prices for ${rfq.number}, ${rfq.customer.name}`,
        inquiryDate: new Date(),
        neededDate: rfq.targetDate,
        rfqId: rfq.id,
        createdBy: access.email,
        items: { create: items.map((i, index) => ({ lineNumber: index + 1, rfqItemId: i.id, partNumber: i.partNumber, description: i.description, quantity: i.quantity, unit: i.unit })) },
      },
      select: { id: true, number: true },
    });
    return NextResponse.json({ ...inquiry, itemCount: items.length }, { status: 201 });
  } catch (error) {
    console.error("POST /api/rfqs/[id]/sourcing error:", error);
    return refuse("Internal server error", 500);
  }
}
