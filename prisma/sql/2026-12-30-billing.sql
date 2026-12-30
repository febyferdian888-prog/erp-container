-- AlterTable
ALTER TABLE "sales_orders" ADD COLUMN     "billing" TEXT NOT NULL DEFAULT 'delivery',
ADD COLUMN     "dpPercent" DECIMAL(5,2);

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'full';

