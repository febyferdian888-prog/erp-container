-- AlterTable
ALTER TABLE "sales_orders" ADD COLUMN     "spmkNumber" TEXT,
ADD COLUMN     "spmkDate" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "work_handovers" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "soId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "handoverDate" TIMESTAMP(3) NOT NULL,
    "place" TEXT NOT NULL,
    "works" TEXT NOT NULL,
    "handedByName" TEXT,
    "handedByTitle" TEXT,
    "receivedByName" TEXT,
    "receivedByTitle" TEXT,
    "receivedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'draft',
    "notes" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "work_handovers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "work_handovers_soId_idx" ON "work_handovers"("soId");

-- CreateIndex
CREATE UNIQUE INDEX "work_handovers_companyId_number_key" ON "work_handovers"("companyId", "number");

-- AddForeignKey
ALTER TABLE "work_handovers" ADD CONSTRAINT "work_handovers_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_handovers" ADD CONSTRAINT "work_handovers_soId_fkey" FOREIGN KEY ("soId") REFERENCES "sales_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The app reads through its own role; Supabase's public roles have no business here.
GRANT SELECT, INSERT, UPDATE, DELETE ON "work_handovers" TO erp_app;
REVOKE ALL ON "work_handovers" FROM anon, authenticated;
