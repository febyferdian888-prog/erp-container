-- AlterTable
ALTER TABLE "rfq_items" ADD COLUMN     "partNumber" TEXT;

-- AlterTable
ALTER TABLE "sales_orders" ADD COLUMN     "flow" INTEGER;

-- AlterTable
ALTER TABLE "purchase_requests" ADD COLUMN     "soId" TEXT;

-- AlterTable
ALTER TABLE "purchase_request_items" ADD COLUMN     "partNumber" TEXT,
ADD COLUMN     "soItemId" TEXT;

-- AlterTable
ALTER TABLE "purchase_orders" ADD COLUMN     "flow" INTEGER;

-- AlterTable
ALTER TABLE "goods_receipt_items" ADD COLUMN     "rejectedQty" DECIMAL(19,4) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "supplier_claims" ADD COLUMN     "outcome" TEXT,
ADD COLUMN     "returnReference" TEXT,
ADD COLUMN     "returnedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "flow" INTEGER,
ADD COLUMN     "validatedAt" TIMESTAMP(3),
ADD COLUMN     "validatedByName" TEXT;

-- AlterTable
ALTER TABLE "deliveries" ADD COLUMN     "flow" INTEGER,
ADD COLUMN     "issuedAt" TIMESTAMP(3),
ADD COLUMN     "issuedBy" TEXT,
ADD COLUMN     "receivedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "delivery_items" ADD COLUMN     "soItemId" TEXT;

-- AlterTable
ALTER TABLE "price_inquiries" ADD COLUMN     "prId" TEXT,
ADD COLUMN     "rfqId" TEXT;

-- AlterTable
ALTER TABLE "price_inquiry_items" ADD COLUMN     "rfqItemId" TEXT;

-- CreateTable
CREATE TABLE "stage_exceptions" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "referenceType" TEXT NOT NULL,
    "referenceId" TEXT NOT NULL,
    "rule" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stage_exceptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stage_exceptions_companyId_idx" ON "stage_exceptions"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "stage_exceptions_referenceType_referenceId_rule_key" ON "stage_exceptions"("referenceType", "referenceId", "rule");

-- CreateIndex
CREATE INDEX "purchase_requests_soId_idx" ON "purchase_requests"("soId");

-- CreateIndex
CREATE INDEX "purchase_request_items_soItemId_idx" ON "purchase_request_items"("soItemId");

-- CreateIndex
CREATE INDEX "delivery_items_soItemId_idx" ON "delivery_items"("soItemId");

-- CreateIndex
CREATE INDEX "price_inquiries_rfqId_idx" ON "price_inquiries"("rfqId");

-- CreateIndex
CREATE INDEX "price_inquiries_prId_idx" ON "price_inquiries"("prId");

-- CreateIndex
CREATE INDEX "price_inquiry_items_rfqItemId_idx" ON "price_inquiry_items"("rfqItemId");

-- AddForeignKey
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_soId_fkey" FOREIGN KEY ("soId") REFERENCES "sales_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_inquiries" ADD CONSTRAINT "price_inquiries_rfqId_fkey" FOREIGN KEY ("rfqId") REFERENCES "rfqs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_inquiries" ADD CONSTRAINT "price_inquiries_prId_fkey" FOREIGN KEY ("prId") REFERENCES "purchase_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage_exceptions" ADD CONSTRAINT "stage_exceptions_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

