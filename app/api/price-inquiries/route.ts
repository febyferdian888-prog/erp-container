import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getAccess, guard } from "@/lib/rbac";
import { nextNumber } from "@/lib/document-number";

interface NewItem {
  partNumber?: string;
  soItemId?: string | null;
  description: string;
  quantity: number;
  unit?: string;
  awardedSupplierId?: string | null;
  quotes?: Record<string, { unitPrice: number | null; leadTimeDays?: number | null; notes?: string | null } | null>;
}

export async function GET() {
  try {
    { const denied = await guard(["purchasing"], "view"); if (denied) return denied; }
    const access = await getAccess();
    const memberships = await prisma.userMembership.findMany({ where: { userId: access!.userId, isActive: true }, select: { companyId: true } });

    const rows = await prisma.priceInquiry.findMany({
      where: { companyId: { in: memberships.map((m) => m.companyId) }, deletedAt: null },
      include: {
        salesOrder: { select: { soNumber: true } },
        rfq: { select: { number: true } },
        purchaseRequest: { select: { requestNumber: true } },
        vendors: { select: { supplierId: true } },
        items: { select: { id: true, poId: true, awardedSupplierId: true, quotes: { select: { supplierId: true } } } },
      },
      orderBy: [{ inquiryDate: "desc" }, { number: "desc" }],
    });

    return NextResponse.json(
      rows.map((r) => ({
        id: r.id, number: r.number, title: r.title, inquiryDate: r.inquiryDate, neededDate: r.neededDate, status: r.status,
        soNumber: r.salesOrder?.soNumber ?? null,
        rfqNumber: r.rfq?.number ?? null,
        requestNumber: r.purchaseRequest?.requestNumber ?? null,
        vendorCount: r.vendors.length,
        itemCount: r.items.length,
        quotedCount: r.items.filter((i) => i.quotes.length > 0).length,
        awardedCount: r.items.filter((i) => i.awardedSupplierId).length,
        poCount: new Set(r.items.map((i) => i.poId).filter(Boolean)).size,
      }))
    );
  } catch (error) {
    console.error("GET /api/price-inquiries error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    { const denied = await guard(["purchasing"], "edit"); if (denied) return denied; }
    const access = await getAccess();
    const body = await req.json();
    const { companyId, title, inquiryDate, neededDate, soId, notes, vendorIds, items } = body;

    const member = await prisma.userMembership.findFirst({ where: { userId: access!.userId, companyId, isActive: true } });
    if (!member) return NextResponse.json({ error: "No access" }, { status: 403 });
    if (!title?.trim() || !inquiryDate) return NextResponse.json({ error: "The title and date are required" }, { status: 400 });
    const cleanItems = (items || []).filter((i: { description?: string; quantity?: number }) => i.description?.trim() && Number(i.quantity) > 0);
    if (!cleanItems.length) return NextResponse.json({ error: "Enter at least one item and its quantity." }, { status: 400 });

    const vendors = [...new Set<string>(vendorIds || [])];
    const date = new Date(inquiryDate);
    const number = await nextNumber(prisma, "PH", companyId, { year: date.getUTCFullYear() });
    const created = await prisma.priceInquiry.create({
      data: {
        companyId,
        number,
        title: title.trim(),
        inquiryDate: date,
        neededDate: neededDate ? new Date(neededDate) : null,
        soId: soId || null,
        notes: notes || null,
        createdBy: access!.email,
        vendors: { create: vendors.map((supplierId) => ({ supplierId })) },
        items: {
          create: cleanItems.map((i: NewItem, idx: number) => {
            const quotes = Object.entries(i.quotes ?? {}).filter(([supplierId, q]) => vendors.includes(supplierId) && Number(q?.unitPrice) > 0);
            return {
              lineNumber: idx + 1,
              partNumber: i.partNumber?.trim() || null,
              soItemId: i.soItemId || null,
              description: i.description.trim(),
              quantity: Number(i.quantity),
              unit: i.unit?.trim() || null,
              awardedSupplierId: quotes.some(([supplierId]) => supplierId === i.awardedSupplierId) ? i.awardedSupplierId : null,
              quotes: { create: quotes.map(([supplierId, q]) => ({ supplierId, unitPrice: Number(q!.unitPrice), leadTimeDays: q!.leadTimeDays ?? null, notes: q!.notes?.trim() || null })) },
            };
          }),
        },
      },
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("POST /api/price-inquiries error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
