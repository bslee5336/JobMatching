// E2E 전용 데이터: 데모 시드 위에 테스트가 쓰는 고정 id와 진행 중인 지원·상담을 만든다. run.py가 만든 kb_e2e DB에서만 실행된다
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../src/lib/auth/password";

if (!/\/kb_e2e(\?|$)/.test(process.env.DATABASE_URL ?? "")) throw new Error("fixture는 kb_e2e DB에서만 실행합니다");
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

const ORG = { KRCO: "cmxu8ai200001m6mdmoz27453", VNCO: "cmxu8ai2a0004m6mdi0fmlpl7", AGENCY: "cmxu8ai2h0007m6mdv06waml6", UNIV: "cmxu8ai2o000am6mdfb6wi4w9", LABOR: "cmxwxegru0001elmd6f9gne4m" };
const CAND = "cmxu8ai3q000nm6mdk2g0zlsj";
const WORKER = "cmxwxkh1p0008mumdrjrd1qre";
const AGENCY_OWNER = "cmxu8ai2h0006m6mdi44wlvrf";
const CNC = "cmxu8ai34000cm6mdslkn7yb5";
const SERVICE = "cmxu8ai3c000gm6md1b98rf3x";
const LANG = "cmxu8ai3h000im6mdo371c572";
const BACHELOR = "cmxu8ai3h000jm6mdkjwowmit";

async function pin(table: string, id: string, where: string, value: string) {
  // 외래 키는 ON UPDATE CASCADE라 함께 바뀐다
  const n = await db.$executeRawUnsafe(`UPDATE "${table}" SET "id" = $1 WHERE "id" = (SELECT "id" FROM "${table}" WHERE ${where} ORDER BY "id" LIMIT 1)`, id, ...[value].filter(() => where.includes("$2")));
  if (n !== 1) throw new Error(`fixture: ${table} ${value} 를 찾지 못했습니다`);
}

async function main() {
  await pin("Organization", ORG.KRCO, `"nameKo" = $2`, "한빛정밀(주)");
  await pin("Organization", ORG.VNCO, `"nameKo" = $2`, "서울전자 비나");
  await pin("Organization", ORG.AGENCY, `"nameKo" = $2`, "하노이 K-유학센터");
  await pin("Organization", ORG.UNIV, `"nameKo" = $2`, "한국글로벌대학교");
  await pin("Organization", ORG.LABOR, `"nameKo" = $2`, "VN-KR 인력송출(주)");
  await pin("User", AGENCY_OWNER, `"email" = $2`, "demo.agency@example.com");
  await pin("CandidateProfile", CAND, `"userId" = (SELECT "id" FROM "User" WHERE "email" = $2)`, "demo.candidate@example.com");
  await pin("JobPosting", CNC, `"title" = $2`, "CNC 가공 기술자 (E-7-3 일반기능인력)");
  await pin("JobPosting", "cmxu8ai34000em6md1pw36vtp", `"title" = $2`, "한국어 통역 사원 (생산관리)");
  await pin("AgencyService", SERVICE, `"title" = $2`, "한국 어학연수(D-4) 종합 패키지");
  await pin("UniversityProgram", LANG, `"title" = $2`, "한국어학당 정규과정 (2027년 3월학기)");
  await pin("UniversityProgram", BACHELOR, `"title" = $2 AND "orgId" = '${ORG.UNIV}'`, "기계공학과 학사과정");
  await pin("UniversityProgram", "cmxu9bu8l003u61md4h2w3hv5", `"level" = 'LANG' AND "orgId" = (SELECT "id" FROM "Organization" WHERE "nameKo" = $2)`, "한국국제대학교");

  const c = await db.candidateProfile.update({ where: { id: CAND }, data: { phone: "0912345678" } });
  const consent = await db.consent.create({ data: { userId: c.userId, kind: `SHARE_WITH_ORG:${ORG.AGENCY}`, version: "2026-12" } });
  await db.consent.create({ data: { userId: c.userId, kind: `SHARE_WITH_ORG:${ORG.UNIV}`, version: "2026-12" } });
  await db.agencyPartnership.create({ data: { agencyOrgId: ORG.AGENCY, universityOrgId: ORG.UNIV, status: "ACTIVE", since: new Date() } });
  await db.agencyEngagement.create({ data: { id: "cmxvqlwe30001lemd0f7bjykh", candidateId: CAND, agencyOrgId: ORG.AGENCY, serviceId: SERVICE, counselorId: AGENCY_OWNER, status: "ACCEPTED", consentId: consent.id, message: "Xin tư vấn" } });
  const now = new Date();
  const app = { orgId: ORG.UNIV, oppType: "UNIV_PROGRAM" as const };
  await db.application.create({ data: { ...app, id: "cmxvqlx2y000dlemd4zs8n5rv", candidateId: CAND, oppId: LANG, status: "ACCEPTED", submittedByAgencyId: ORG.AGENCY, studentConfirmedAt: now, submittedAt: now, message: "Hồ sơ của học viên" } });
  await db.application.create({ data: { ...app, candidateId: CAND, oppId: BACHELOR, status: "WITHDRAWN", submittedByAgencyId: ORG.AGENCY } });

  const w = await db.user.create({
    data: {
      email: "worker@example.com", name: "Nguyễn Văn Thợ", role: "CANDIDATE", locale: "vi", passwordHash: await hashPassword(process.env.DEMO_PASSWORD!),
      consents: {
        create: [
          { kind: `LABOR_DELEGATION:${ORG.LABOR}`, version: "2026-12", revokedAt: now },
          { kind: `SHARE_WITH_ORG:${ORG.UNIV}`, version: "2026-12" },
          { kind: `SHARE_WITH_ORG:${ORG.KRCO}`, version: "2026-12" },
        ],
      },
      candidate: {
        create: {
          id: WORKER, birthDate: new Date("1998-05-01"), residence: "Hà Nội", phone: "0900000000", goals: ["JOB_KR"], skills: ["CNC", "용접"], highestEdu: "HIGH_SCHOOL", experienceMonths: 36,
          krGradUniversity: "한국글로벌대학교", krGradLevel: "BACHELOR", krGradDate: "2026-08", completeness: 90,
          jobPreference: { create: { workCountries: ["KR"], jobCategories: ["MANUFACTURING"] } },
          languageScores: { create: { test: "TOPIK_II", level: 4, takenAt: new Date("2026-12-01") } },
        },
      },
    },
  });
  void w;
  await db.application.create({ data: { candidateId: WORKER, orgId: ORG.KRCO, oppType: "JOB", oppId: CNC, status: "ACCEPTED", submittedAt: now, message: "Tôi có 3 năm kinh nghiệm CNC" } });
  await db.application.create({ data: { ...app, candidateId: WORKER, oppId: LANG, status: "COMPLETED", submittedAt: now } });
  console.log("fixture ok");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
