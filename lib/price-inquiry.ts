import { prisma } from "@/lib/db";
import { nextNumber, withNextNumber } from "@/lib/document-number";
import { FLOW } from "@/lib/flow";
import { requestFor, settleRequest } from "@/lib/purchase-link";
import { normPart } from "@/lib/part-match";

const r2 = (n: number) => Math.round(n * 100) / 100;

// One draft purchase order per awarded vendor. Lines already turned into a PO are skipped.
export async function createPurchaseOrdersFromAward(inquiryId: string, userEmail: string) {
  const inquiry = await prisma.priceInquiry.findUnique({
    where: { id: inquiryId },
    include: { items: { include: { quotes: true }, orderBy: { lineNumber: "asc" } } },
  });
  if (!inquiry || inquiry.deletedAt) throw new Error("Price inquiry not found");

  const pending = inquiry.items.filter((i) => i.awardedSupplierId && !i.poId);
  if (!pending.length) throw new Error("No chosen items need a PO.");

  const bySupplier = new Map<string, typeof pending>();
  for (const item of pending) {
    const quote = item.quotes.find((q) => q.supplierId === item.awardedSupplierId);
    if (!quote) throw new Error(`${item.description} has no price from the chosen vendor.`);
    if (!bySupplier.has(item.awardedSupplierId!)) bySupplier.set(item.awardedSupplierId!, []);
    bySupplier.get(item.awardedSupplierId!)!.push(item);
  }

  const soItemIds = pending.map((i) => i.soItemId).filter((v): v is string => !!v);
  const soItemRows = soItemIds.length
    ? await prisma.salesOrderItem.findMany({ where: { id: { in: soItemIds } }, select: { id: true, soId: true } })
    : [];
  const soOfItem = new Map(soItemRows.map((r) => [r.id, r.soId]));

  const products = await prisma.product.findMany({ where: { companyId: inquiry.companyId, deletedAt: null }, select: { id: true, sku: true } });
  const productBySku = new Map(products.map((p) => [normPart(p.sku), p.id]));

  const created: { id: string; poNumber: string; supplierId: string; total: number; lines: number }[] = [];
  for (const [supplierId, items] of bySupplier) {
    const lines = items.map((item, idx) => {
      const price = Number(item.quotes.find((q) => q.supplierId === supplierId)!.unitPrice);
      const productId = item.partNumber ? productBySku.get(normPart(item.partNumber)) ?? null : null;
      return {
        item,
        data: {
          lineNumber: idx + 1,
          productId,
          soItemId: item.soItemId && soOfItem.has(item.soItemId) ? item.soItemId : null,
          description: item.description,
          quantity: item.quantity,
          unit: item.unit,
          unitPrice: price,
          subtotal: r2(Number(item.quantity) * price),
          notes: item.partNumber && !productId ? `Part: ${item.partNumber}` : null,
        },
      };
    });
    const poSoIds = [...new Set(items.map((i) => (i.soItemId ? soOfItem.get(i.soItemId) : undefined)).filter((v): v is string => !!v))];
    if (!poSoIds.length && inquiry.soId) poSoIds.push(inquiry.soId);
    const prId = inquiry.prId ?? (await requestFor(prisma, inquiry.companyId, items.map((i) => i.soItemId)));
    const po = await withNextNumber(() => prisma.$transaction(async (tx) => {
      const made = await tx.purchaseOrder.create({
        data: {
          companyId: inquiry.companyId,
          supplierId,
          prId,
          flow: FLOW,
          soId: poSoIds[0] ?? inquiry.soId,
          sources: { create: poSoIds.map((soId) => ({ soId })) },
          poNumber: await nextNumber(tx, "PO", inquiry.companyId),
          poDate: new Date(),
          status: "draft",
          notes: `From price inquiry ${inquiry.number}`,
          createdBy: userEmail,
          items: { create: lines.map((l) => l.data) },
        },
      });
      const { count } = await tx.priceInquiryItem.updateMany({ where: { id: { in: items.map((i) => i.id) }, poId: null }, data: { poId: made.id } });
      // Someone else turned these items into a PO at the same moment.
      if (count !== items.length) throw new Error("No chosen items need a PO.");
      return made;
    }));
    await settleRequest(prisma, prId);
    created.push({ id: po.id, poNumber: po.poNumber, supplierId, total: r2(lines.reduce((s, l) => s + l.data.subtotal, 0)), lines: lines.length });
  }

  const remaining = await prisma.priceInquiryItem.count({ where: { inquiryId, poId: null } });
  if (remaining === 0) await prisma.priceInquiry.update({ where: { id: inquiryId }, data: { status: "awarded" } });
  return created;
}
