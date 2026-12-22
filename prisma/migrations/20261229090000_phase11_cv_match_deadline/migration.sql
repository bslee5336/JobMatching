-- AlterTable
ALTER TABLE "CandidateProfile" ADD COLUMN     "cvText" TEXT,
ADD COLUMN     "cvUploadedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "JobPosting" ADD COLUMN     "closesAt" TIMESTAMP(3),
ADD COLUMN     "headcount" INTEGER;

-- AlterTable
ALTER TABLE "UniversityProgram" ADD COLUMN     "closesAt" TIMESTAMP(3),
ADD COLUMN     "headcount" INTEGER;

-- AlterTable
ALTER TABLE "Bookmark" ADD COLUMN     "remindedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "MatchQueue" (
    "id" TEXT NOT NULL,
    "oppType" "OppType" NOT NULL,
    "oppId" TEXT NOT NULL,
    "candidateIds" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MatchQueue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MatchQueue_createdAt_idx" ON "MatchQueue"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MatchQueue_oppType_oppId_key" ON "MatchQueue"("oppType", "oppId");
