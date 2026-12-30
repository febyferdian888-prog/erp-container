import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { guard } from "@/lib/rbac";
import { findUnregisteredParts, unregisteredMessage } from "@/lib/part-registry";
import { formatMdaQuotationNumber, isNumberTaken, nextQuotationSequence, withNextNumber } from "@/lib/document-number";

const numberUsed = () => NextResponse.json({ error: "This quotation number is already used." }, { status: 400 });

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

    const quotations = await prisma.quotation.findMany({
      where: {
        companyId: { in: companyIds },
        deletedAt: null,
      },
      include: {
        customer: { select: { id: true, name: true } },
        items: { select: { id: true, lineNumber: true, subtotal: true } },
      },
      orderBy: [{ createdAt: "desc" }, { number: "desc" }],
    });

    const quotationsWithTotals = quotations.map((q: any) => {
      const subtotal = q.items.reduce(
        (sum: number, item: any) => sum + Number(item.subtotal || 0),
        0
      );
      const ppn = (subtotal * Number(q.ppnPercent)) / 100;
      const pph = (subtotal * Number(q.pphPercent)) / 100;
      return { ...q, totalAmount: subtotal + ppn - pph };
    });

    return NextResponse.json(quotationsWithTotals);
  } catch (error) {
    console.error("GET /api/quotations error:", error);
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
    const {
      companyId,
      customerId,
      rfqId,
      number,
      quotationDate,
      expiryDate,
      paymentTerms,
      validityDays,
      pic,
      ppnPercent,
      pphPercent,
      notes,
      items,
    } = body;

    const membership = await prisma.userMembership.findFirst({
      where: { userId: session.user.id, companyId },
    }).catch(() => null);

    if (!membership) {
      return NextResponse.json({ error: "No access" }, { status: 403 });
    }

    {
      const missing = await findUnregisteredParts(prisma, companyId, items || []);
      if (missing.length) {
        return NextResponse.json({ error: unregisteredMessage(missing), code: "PART_NOT_REGISTERED", missing }, { status: 400 });
      }
    }

    const nextQuotationNumber = async () => {
      const qDate = new Date(quotationDate);
      const existingNumbers = (
        await prisma.quotation.findMany({ where: { companyId }, select: { number: true } })
      ).map((q) => q.number);
      return formatMdaQuotationNumber(nextQuotationSequence(existingNumbers, qDate), qDate);
    };
    if (number) {
      const existing = await prisma.quotation.findUnique({
        where: { companyId_number: { companyId, number } },
      });
      if (existing) return numberUsed();
    }

    if (rfqId) {
      const rfq = await prisma.rFQ.findUnique({ where: { id: rfqId }, select: { companyId: true } });
      if (!rfq || rfq.companyId !== companyId) {
        return NextResponse.json({ error: "RFQ not found for this company" }, { status: 400 });
      }
    }

    const save = async () => prisma.quotation.create({
      data: {
        companyId,
        customerId,
        rfqId: rfqId || null,
        number: number || (await nextQuotationNumber()),
        quotationDate: new Date(quotationDate),
        expiryDate: new Date(expiryDate),
        paymentTerms,
        validityDays: validityDays ?? 14,
        pic,
        ppnPercent: ppnPercent ?? 11,
        pphPercent: pphPercent ?? 0,
        notes,
        status: "draft",
        revisionNumber: 1,
        items: {
          create: (items || []).map((item: any) => ({
            lineNumber: item.lineNumber,
            partNumber: item.partNumber,
            description: item.description,
            specification: item.specification,
            quantity: item.quantity,
            unit: item.unit,
            unitPrice: item.unitPrice,
            subtotal: item.subtotal,
            notes: item.notes,
          })),
        },
      },
      include: { customer: true, items: true },
    });
    // A number the user typed is never swapped for another one.
    const quotation = number
      ? await save().catch((error) => { if (isNumberTaken(error)) return null; throw error; })
      : await withNextNumber(save);
    if (!quotation) return numberUsed();

    if (rfqId) {
      await prisma.rFQ.update({ where: { id: rfqId }, data: { status: "quoted" } }).catch(() => {});
    }

    return NextResponse.json(quotation, { status: 201 });
  } catch (error) {
    console.error("POST /api/quotations error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
