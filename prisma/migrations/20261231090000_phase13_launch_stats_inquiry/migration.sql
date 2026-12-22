-- CreateTable
CREATE TABLE "SystemState" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemState_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "DailyStat" (
    "day" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "n" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DailyStat_pkey" PRIMARY KEY ("day","key")
);

-- CreateTable
CREATE TABLE "Inquiry" (
    "id" TEXT NOT NULL,
    "orgType" "OrgType" NOT NULL,
    "orgName" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "message" TEXT NOT NULL,
    "locale" "Locale" NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "note" TEXT,
    "handledById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Inquiry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DailyStat_key_day_idx" ON "DailyStat"("key", "day");

-- CreateIndex
CREATE INDEX "Inquiry_status_createdAt_idx" ON "Inquiry"("status", "createdAt");

-- CreateIndex
CREATE INDEX "CandidateProfile_updatedAt_idx" ON "CandidateProfile"("updatedAt");

-- CreateIndex
CREATE INDEX "JobPosting_status_createdAt_idx" ON "JobPosting"("status", "createdAt");

-- CreateIndex
CREATE INDEX "JobPosting_orgId_status_idx" ON "JobPosting"("orgId", "status");

-- CreateIndex
CREATE INDEX "AgencyService_status_createdAt_idx" ON "AgencyService"("status", "createdAt");

-- CreateIndex
CREATE INDEX "AgencyService_orgId_status_idx" ON "AgencyService"("orgId", "status");

-- CreateIndex
CREATE INDEX "UniversityProgram_status_createdAt_idx" ON "UniversityProgram"("status", "createdAt");

-- CreateIndex
CREATE INDEX "UniversityProgram_orgId_status_idx" ON "UniversityProgram"("orgId", "status");
