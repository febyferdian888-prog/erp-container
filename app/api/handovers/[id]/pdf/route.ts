import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { getAccess, guard } from "@/lib/rbac";
import { userHasCompanyAccess } from "@/lib/company-access";
import { HandoverPdfDocument } from "@/lib/handover-pdf";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    { const denied = await guard(["sales", "operational"], "view"); if (denied) return denied; }
    const access = await getAccess();
    const { id } = await params;
    const handover = await prisma.workHandover.findFirst({
      where: { id, deletedAt: null },
      include: { company: true, salesOrder: { select: { poNumber: true, poDate: true, spmkNumber: true, spmkDate: true, billing: true, customer: true } } },
    });
    if (!handover || !(await userHasCompanyAccess(prisma, access!.userId, handover.companyId))) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const { company, salesOrder } = handover;
    // The company address is kept in capitals; on a letter it reads better as on the printed letterhead.
    const calm = (s: string) => s.replace(/\S+/g, (w) => (/\d|^DKI$/.test(w) || w !== w.toUpperCase() ? w : w[0] + w.slice(1).toLowerCase()));
    const address = (p: { address: string | null; city: string | null; province: string | null; postalCode: string | null }) =>
      [p.address, p.city, [p.province, p.postalCode].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    const buffer = await renderToBuffer(HandoverPdfDocument({
      data: {
        letterhead: {
          logo: company.logo,
          address: [company.address, [company.city, [company.province, company.postalCode].filter(Boolean).join(" ")].filter(Boolean).join(", ")].flatMap((line) => (line ? [calm(line)] : [])),
        },
        number: handover.number, date: handover.handoverDate, place: handover.place, works: handover.works.split("\n"),
        poNumber: salesOrder.poNumber, poDate: salesOrder.poDate, spmkNumber: salesOrder.spmkNumber, spmkDate: salesOrder.spmkDate,
        staged: salesOrder.billing === "staged",
        first: { name: company.name, address: calm(address(company)), signer: handover.handedByName, title: handover.handedByTitle },
        second: { name: salesOrder.customer.name, address: address(salesOrder.customer), signer: handover.receivedByName, title: handover.receivedByTitle },
      },
    }));
    return new NextResponse(new Uint8Array(buffer), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${handover.number.replaceAll("/", "-").replace(/[^\x20-\x7e]|"/g, "")}.pdf"` },
    });
  } catch (error) {
    console.error("GET /api/handovers/[id]/pdf error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
