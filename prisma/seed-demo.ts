// 데모 데이터: npm run db:seed:demo  (개발 환경 전용, 여러 번 실행해도 중복 생성하지 않음)
// 계정 비밀번호는 .env 의 DEMO_PASSWORD
import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../src/lib/auth/password";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

type OrgSeed = {
  email: string;
  name: string;
  locale: "ko" | "vi" | "en";
  org: {
    type: "COMPANY" | "STUDY_AGENCY" | "UNIVERSITY" | "LABOR_AGENT";
    nameKo: string;
    nameVi?: string;
    country: string;
    region: string;
    bizRegNo: string;
    agencyLicenseNo?: string;
    ieqasCertified?: boolean;
    description?: string;
  };
};

const ORGS: OrgSeed[] = [
  {
    email: "demo.company.kr@example.com",
    name: "김채용",
    locale: "ko",
    org: { type: "COMPANY", nameKo: "한빛정밀(주)", country: "KR", region: "경기 화성", bizRegNo: "123-45-67890", description: "자동차 부품 정밀가공 전문 기업" },
  },
  {
    email: "demo.company.vn@example.com",
    name: "Park Minho",
    locale: "ko",
    org: {
      type: "COMPANY",
      nameKo: "서울전자 비나",
      nameVi: "Seoul Electronics Vina",
      country: "VN",
      region: "Bắc Ninh",
      bizRegNo: "0109876543",
      description: "베트남 박닌 소재 한국계 전자부품 제조사",
    },
  },
  {
    email: "demo.agency@example.com",
    name: "Nguyễn Thu Hà",
    locale: "vi",
    org: {
      type: "STUDY_AGENCY",
      nameKo: "하노이 K-유학센터",
      nameVi: "Trung tâm Du học K-Study Hà Nội",
      country: "VN",
      region: "Hà Nội",
      bizRegNo: "0101234567",
      agencyLicenseNo: "DH-2026-0315",
      description: "한국 어학연수·학위과정 유학 상담 전문",
    },
  },
  {
    email: "demo.university@example.com",
    name: "이입학",
    locale: "ko",
    org: {
      type: "UNIVERSITY",
      nameKo: "한국글로벌대학교",
      country: "KR",
      region: "대전",
      bizRegNo: "314-82-00000",
      ieqasCertified: true,
      description: "교육국제화역량 인증대학 (IEQAS)",
    },
  },
  {
    email: "demo.labor@example.com",
    name: "Trần Văn Minh",
    locale: "vi",
    org: {
      type: "LABOR_AGENT",
      nameKo: "VN-KR 인력송출(주)",
      nameVi: "Công ty Phái cử Lao động VN-KR",
      country: "VN",
      region: "Hà Nội",
      bizRegNo: "0108888888",
      agencyLicenseNo: "GP-123/LĐTBXH",
      description: "해외취업 송출 허가 기관 (데모)",
    },
  },
];

// 데모 기관은 PRO 요금제로 시작 (AI 도우미·게시 한도 확인용). 데모 전용 — 운영 DB에는 시드하지 않는다.
const DEMO_PLAN = { plan: "PRO", planUntil: new Date(Date.now() + 365 * 86400_000) };

async function main() {
  const password = process.env.DEMO_PASSWORD;
  if (!password) throw new Error("DEMO_PASSWORD 를 .env 에 설정하세요");
  const passwordHash = await hashPassword(password);

  const orgIds: Record<string, string> = {};
  for (const s of ORGS) {
    const existing = await db.user.findUnique({ where: { email: s.email }, include: { memberships: true } });
    if (existing) {
      orgIds[s.org.type + s.org.country] = existing.memberships[0].orgId;
      await db.organization.update({ where: { id: existing.memberships[0].orgId }, data: DEMO_PLAN });
      continue;
    }
    const user = await db.user.create({
      data: {
        email: s.email,
        name: s.name,
        locale: s.locale,
        role: "ORG_MEMBER",
        passwordHash,
        memberships: {
          create: { role: "OWNER", org: { create: { ...s.org, ...DEMO_PLAN, verifyStatus: "VERIFIED", reviewedAt: new Date() } } },
        },
      },
      include: { memberships: true },
    });
    orgIds[s.org.type + s.org.country] = user.memberships[0].orgId;
  }

  const krCompany = orgIds.COMPANYKR;
  const vnCompany = orgIds.COMPANYVN;
  const agency = orgIds.STUDY_AGENCYVN;
  const univ = orgIds.UNIVERSITYKR;

  if ((await db.jobPosting.count({ where: { orgId: { in: [krCompany, vnCompany] } } })) === 0) {
    await db.jobPosting.createMany({
      data: [
        {
          orgId: krCompany,
          workCountry: "KR",
          title: "CNC 가공 기술자 (E-7-3 일반기능인력)",
          category: "MANUFACTURING",
          visaTypes: ["E-7-3"],
          minTopik: 3,
          minExperienceMonths: 24,
          minEdu: "HIGH_SCHOOL",
          salaryMin: 3_000_000,
          salaryMax: 3_600_000,
          currency: "KRW",
          housing: true,
          region: "경기 화성",
          description: "CNC 선반·밀링 가공 및 품질 검사. 기숙사 제공, 4대 보험.",
          descLang: "ko",
          status: "OPEN",
        },
        {
          orgId: krCompany,
          workCountry: "KR",
          title: "용접공 (F-4·H-2 비자 소지자)",
          category: "WELDING",
          visaTypes: ["F-4", "H-2"],
          minExperienceMonths: 12,
          salaryMin: 3_200_000,
          currency: "KRW",
          housing: false,
          region: "경남 창원",
          description: "CO2·TIG 용접. 이미 한국 체류 자격이 있는 분 대상.",
          descLang: "ko",
          status: "OPEN",
        },
        {
          orgId: vnCompany,
          workCountry: "VN",
          title: "한국어 통역 사원 (생산관리)",
          category: "INTERPRETER",
          visaTypes: [],
          minTopik: 4,
          minEdu: "COLLEGE",
          salaryMin: 18_000_000,
          salaryMax: 25_000_000,
          currency: "VND",
          housing: false,
          region: "Bắc Ninh",
          description: "Phiên dịch tiếng Hàn cho bộ phận sản xuất, hỗ trợ quản lý chất lượng.",
          descLang: "vi",
          status: "OPEN",
        },
        {
          orgId: vnCompany,
          workCountry: "VN",
          title: "QC Engineer",
          category: "ENGINEERING",
          visaTypes: [],
          minTopik: 2,
          minExperienceMonths: 12,
          minEdu: "BACHELOR",
          salaryMin: 15_000_000,
          currency: "VND",
          housing: false,
          region: "Bắc Ninh",
          description: "Quality inspection of SMT lines. Basic Korean preferred.",
          descLang: "en",
          status: "OPEN",
        },
      ],
    });
  }

  if ((await db.agencyService.count({ where: { orgId: agency } })) === 0) {
    await db.agencyService.createMany({
      data: [
        {
          orgId: agency,
          title: "한국 어학연수(D-4) 종합 패키지",
          levels: ["LANG"],
          scope: ["CONSULT", "APPLY_PROXY", "VISA", "DORM", "PICKUP"],
          feeAmount: 25_000_000,
          feeCurrency: "VND",
          consultLangs: ["vi", "ko"],
          branches: ["Hà Nội"],
          online: true,
          description: "Tư vấn chọn trường, hồ sơ nhập học, xin visa D-4 và hỗ trợ ký túc xá.",
          descLang: "vi",
          status: "OPEN",
        },
        {
          orgId: agency,
          title: "학부·대학원 진학(D-2) 상담",
          levels: ["BACHELOR", "MASTER"],
          scope: ["CONSULT", "TRANSLATION", "VISA"],
          feeAmount: 15_000_000,
          feeCurrency: "VND",
          consultLangs: ["vi", "ko", "en"],
          branches: ["Hà Nội"],
          online: false,
          description: "Tư vấn trực tiếp tại văn phòng Hà Nội: chọn ngành, dịch thuật hồ sơ, visa D-2.",
          descLang: "vi",
          status: "OPEN",
        },
      ],
    });
  }

  if ((await db.universityProgram.count({ where: { orgId: univ } })) === 0) {
    await db.universityProgram.createMany({
      data: [
        {
          orgId: univ,
          title: "한국어학당 정규과정 (2027년 3월학기)",
          level: "LANG",
          intake: "2027-03",
          durationWeeks: 10,
          tuitionKrwPerSem: 1_600_000,
          dormKrwPerSem: 900_000,
          minFundsUsd: 10_000,
          description: "주 5일 하루 4시간 한국어 수업. 수료 후 학부 진학 연계.",
          descLang: "ko",
          status: "OPEN",
        },
        {
          orgId: univ,
          title: "기계공학과 학사과정",
          level: "BACHELOR",
          major: "기계공학",
          intake: "2027-09",
          minTopik: 3,
          minIelts: 5.5,
          tuitionKrwPerSem: 4_200_000,
          dormKrwPerSem: 1_100_000,
          minFundsUsd: 20_000,
          scholarships: [{ name: "TOPIK 4급 이상 30% 감면" }],
          description: "외국인 전형. TOPIK 3급 또는 IELTS 5.5 이상.",
          descLang: "ko",
          status: "OPEN",
        },
      ],
    });
  }

  // 데모 후보자 (프로필 일부만 채워 '보완 필요' 상태를 확인할 수 있게 함)
  const candEmail = "demo.candidate@example.com";
  if (!(await db.user.findUnique({ where: { email: candEmail } }))) {
    await db.user.create({
      data: {
        email: candEmail,
        name: "Trần Văn An",
        locale: "vi",
        role: "CANDIDATE",
        passwordHash,
        consents: { create: [{ kind: "PRIVACY", version: "2026-12" }, { kind: "CROSS_BORDER", version: "2026-12" }] },
        candidate: {
          create: {
            birthDate: new Date("2001-05-12"),
            residence: "Hà Nội",
            highestEdu: "HIGH_SCHOOL",
            experienceMonths: 30,
            goals: ["JOB_KR", "STUDY_LANG"],
            summary: "Thợ CNC 2,5 năm kinh nghiệm, đang học tiếng Hàn, muốn làm việc tại Hàn Quốc.",
            summaryLang: "vi",
            completeness: 0,
            jobPreference: { create: { workCountries: ["KR", "VN"], jobCategories: ["MANUFACTURING", "WELDING"] } },
            studyPreference: { create: { levels: ["LANG"], majors: [], regions: [], provableFundsUsd: 8_000 } },
            languageScores: { create: { test: "TOPIK_II", level: 2, takenAt: new Date("2026-10-20") } },
          },
        },
      },
    });
  }

  console.log("[seed:demo] done. 계정: demo.company.kr / demo.company.vn / demo.agency / demo.university / demo.candidate @example.com");
}

main().finally(() => db.$disconnect());
