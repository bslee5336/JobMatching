-- DropIndex
DROP INDEX "Application_oppType_oppId_idx";

-- AlterTable
ALTER TABLE "CandidateProfile" ADD COLUMN     "experienceMonths" INTEGER,
ADD COLUMN     "highestEdu" TEXT,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "skills" TEXT[];

-- AlterTable
ALTER TABLE "StudyPreference" DROP COLUMN "highestEdu";

-- AlterTable
ALTER TABLE "LanguageScore" ALTER COLUMN "score" SET DATA TYPE DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "JobPosting" ADD COLUMN     "minEdu" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- AlterTable
ALTER TABLE "AgencyService" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- AlterTable
ALTER TABLE "UniversityProgram" ADD COLUMN     "descLang" "Locale" NOT NULL DEFAULT 'ko',
ADD COLUMN     "description" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "title" TEXT NOT NULL,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- AlterTable
ALTER TABLE "AgencyEngagement" ADD COLUMN     "message" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL,
ALTER COLUMN "serviceId" SET NOT NULL;

-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "message" TEXT,
ADD COLUMN     "orgId" TEXT NOT NULL,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL,
ALTER COLUMN "status" SET DEFAULT 'SUBMITTED';

-- CreateIndex
CREATE INDEX "AgencyEngagement_agencyOrgId_status_idx" ON "AgencyEngagement"("agencyOrgId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AgencyEngagement_candidateId_serviceId_key" ON "AgencyEngagement"("candidateId", "serviceId");

-- CreateIndex
CREATE INDEX "Application_orgId_status_idx" ON "Application"("orgId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Application_candidateId_oppType_oppId_key" ON "Application"("candidateId", "oppType", "oppId");

-- AddForeignKey
ALTER TABLE "AgencyEngagement" ADD CONSTRAINT "AgencyEngagement_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "AgencyService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

