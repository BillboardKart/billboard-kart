-- AlterEnum
ALTER TYPE "billboard_lifecycle_status" ADD VALUE IF NOT EXISTS 'rejected';

-- AlterTable
ALTER TABLE "billboards" ADD COLUMN     "reviewed_by" UUID,
ADD COLUMN     "reviewed_at" TIMESTAMPTZ(6),
ADD COLUMN     "rejection_reason" TEXT;

-- AddForeignKey
ALTER TABLE "billboards" ADD CONSTRAINT "billboards_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
