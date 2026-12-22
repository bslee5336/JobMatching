-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "pendingNameAt" TIMESTAMP(3),
ADD COLUMN     "pendingNameEn" TEXT,
ADD COLUMN     "pendingNameVi" TEXT;
