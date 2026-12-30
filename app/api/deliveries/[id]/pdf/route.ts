import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { DeliveryPdfDocument, DeliveryPdfData } from "@/lib/delivery-pdf";
import { guard } from "@/lib/rbac";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    { const denied = await guard(["sales", "warehouse"], "view"); if (denied) return denied; }
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const delivery = await prisma.delivery.findUnique({
      where: { id },
      include: {
        company: true,
        customer: true,
        salesOrder: { select: { poNumber: true } },
        items: { orderBy: { lineNumber: "asc" } },
      },
    });

    if (!delivery) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const membership = await prisma.userMembership.findFirst({
      where: { userId: session.user.id, companyId: delivery.companyId },
    });
    if (!membership) {
      return NextResponse.json({ error: "No access" }, { status: 403 });
    }

    const data: DeliveryPdfData = {
      deliveryNumber: delivery.deliveryNumber,
      deliveryDate: delivery.deliveryDate.toISOString(),
      poReference: delivery.salesOrder?.poNumber ?? null,
      vehicleNumber: delivery.vehicleNumber,
      driverName: delivery.driverName,
      shippingAddress: delivery.shippingAddress,
      shipmentByName: delivery.shipmentByName,
      acknowledgedByName: delivery.acknowledgedByName,
      receivedByName: delivery.receivedByName,
      notes: delivery.notes,
      company: {
        name: delivery.company.name,
        address: delivery.company.address,
        city: delivery.company.city,
        province: delivery.company.province,
        postalCode: delivery.company.postalCode,
        logo: delivery.company.logo,
      },
      customer: {
        name: delivery.customer.name,
        address: delivery.customer.address,
        city: delivery.customer.city,
      },
      items: delivery.items.map((item) => ({
        lineNumber: item.lineNumber,
        partNumber: item.partNumber,
        description: item.description,
        quantity: Number(item.quantity),
        unit: item.unit,
        notes: item.notes,
      })),
    };

    const buffer = await renderToBuffer(DeliveryPdfDocument({ data }));

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${delivery.deliveryNumber}.pdf"`,
      },
    });
  } catch (error) {
    console.error("GET /api/deliveries/[id]/pdf error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
