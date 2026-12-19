// 샘플 데이터: npm run db:seed:samples (개발 전용, 여러 번 실행해도 중복 생성하지 않음)
// 채용 공고·유학원 서비스·대학 과정·후보자를 각 30개씩 만든다. 모든 이름·회사는 가상이다.
// 계정 비밀번호는 .env 의 DEMO_PASSWORD, 이메일은 sample.*@example.com
import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../src/lib/auth/password";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

// 결정적 의사난수 (실행할 때마다 같은 데이터)
let seed = 20261219;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));

const N = 30;

// ───────── 기관 ─────────
const KR_COMPANIES = [
  ["대한정밀(주)", "경기 화성"], ["새한용접기술", "경남 창원"], ["한강건설산업", "서울"], ["미래소프트", "경기 성남"],
  ["코리아케어센터", "부산"], ["동해물류", "인천"], ["푸른농업법인", "충남 논산"], ["한성호텔그룹", "제주"],
] as const;
const VN_COMPANIES = [
  ["서울전자 비나 2", "Seoul Electronics Vina 2", "Bắc Ninh"], ["한국섬유 하이퐁", "Han Textile Hải Phòng", "Hải Phòng"],
  ["K-푸드 베트남", "K-Food Vietnam", "TP. Hồ Chí Minh"], ["대우정공 비나", "Daewoo Precision Vina", "Hưng Yên"],
  ["코리아IT 다낭", "Korea IT Đà Nẵng", "Đà Nẵng"], ["한빛무역 하노이", "Hanbit Trading Hà Nội", "Hà Nội"],
] as const;
const AGENCIES = [
  ["하노이 글로벌유학", "Du học Toàn Cầu Hà Nội", "Hà Nội"], ["호치민 K-스터디", "K-Study Hồ Chí Minh", "TP. Hồ Chí Minh"],
  ["다낭 한국유학원", "Du học Hàn Quốc Đà Nẵng", "Đà Nẵng"], ["하이퐁 에듀브릿지", "EduBridge Hải Phòng", "Hải Phòng"],
  ["껀터 유학센터", "Trung tâm Du học Cần Thơ", "Cần Thơ"], ["응에안 코리아에듀", "Korea Edu Nghệ An", "Nghệ An"],
] as const;
const UNIVERSITIES = [
  ["한국국제대학교", "서울"], ["동남과학기술대학교", "부산"], ["중부대학교", "대전"],
  ["서해대학교", "인천"], ["남도대학교", "광주"], ["동북글로벌대학교", "대구"],
] as const;

// ───────── 공고 템플릿 ─────────
const JOB_TEMPLATES = {
  KR: [
    { category: "MANUFACTURING", title: "자동차 부품 생산직 (E-7-3)", visas: ["E-7-3"], topik: 3, exp: 24, edu: "HIGH_SCHOOL", sal: [2_800_000, 3_300_000], desc: "프레스·사출 라인 운영과 품질 점검. 기숙사 제공, 4대 보험." },
    { category: "WELDING", title: "조선소 용접공 (E-7-3)", visas: ["E-7-3"], topik: 2, exp: 36, edu: "HIGH_SCHOOL", sal: [3_400_000, 4_200_000], desc: "선박 블록 CO2·TIG 용접. 용접 자격증 보유자 우대." },
    { category: "CONSTRUCTION", title: "건설 현장 기능공 (F-4·H-2)", visas: ["F-4", "H-2"], topik: 0, exp: 12, edu: null, sal: [3_000_000, 3_600_000], desc: "형틀·철근 작업. 한국 체류 자격이 이미 있는 분 대상." },
    { category: "IT", title: "웹 개발자 (E-7-1)", visas: ["E-7-1"], topik: 3, exp: 24, edu: "BACHELOR", sal: [3_800_000, 5_000_000], desc: "React·Node.js 기반 서비스 개발. 베트남어 가능자 우대." },
    { category: "CAREGIVING", title: "요양보호 보조 (F-2·F-6)", visas: ["F-2", "F-6"], topik: 3, exp: 0, edu: null, sal: [2_400_000, 2_800_000], desc: "요양원 어르신 생활 보조. 요양보호사 자격 취득 지원." },
    { category: "LOGISTICS", title: "물류센터 관리 보조 (D-10 구직 가능)", visas: ["D-10", "F-2"], topik: 4, exp: 0, edu: "BACHELOR", sal: [2_700_000, 3_100_000], desc: "한국 대학 졸업 유학생 대상 물류 관리 직무." },
    { category: "AGRICULTURE", title: "스마트팜 운영 기술자 (E-7-4)", visas: ["E-7-4"], topik: 2, exp: 12, edu: "HIGH_SCHOOL", sal: [2_600_000, 3_000_000], desc: "온실 환경 제어와 수확 관리. 숙소 제공." },
    { category: "HOSPITALITY", title: "호텔 프런트 (F-2·F-5)", visas: ["F-2", "F-5"], topik: 4, exp: 6, edu: "COLLEGE", sal: [2_600_000, 3_000_000], desc: "외국인 투숙객 응대. 베트남어·영어 가능자 우대." },
  ],
  VN: [
    { category: "INTERPRETER", title: "Phiên dịch tiếng Hàn sản xuất", topik: 4, exp: 0, edu: "COLLEGE", sal: [16_000_000, 24_000_000], lang: "vi", desc: "Phiên dịch cho quản lý người Hàn tại xưởng, dịch tài liệu kỹ thuật." },
    { category: "ENGINEERING", title: "Kỹ sư bảo trì thiết bị", topik: 2, exp: 24, edu: "BACHELOR", sal: [18_000_000, 28_000_000], lang: "vi", desc: "Bảo trì máy CNC và dây chuyền tự động, ưu tiên biết tiếng Hàn." },
    { category: "OFFICE_ADMIN", title: "한국어 가능 총무 사원", topik: 3, exp: 12, edu: "BACHELOR", sal: [14_000_000, 20_000_000], lang: "ko", desc: "법인 총무·인사 업무, 한국 본사와 소통." },
    { category: "SALES", title: "Sales Executive (Korean clients)", topik: 3, exp: 12, edu: "BACHELOR", sal: [15_000_000, 30_000_000], lang: "en", desc: "Manage Korean B2B accounts in Vietnam, prepare quotations and follow-ups." },
    { category: "IT", title: "Lập trình viên Java (dự án Hàn Quốc)", topik: 2, exp: 24, edu: "BACHELOR", sal: [25_000_000, 40_000_000], lang: "vi", desc: "Phát triển hệ thống cho khách hàng Hàn Quốc theo mô hình offshore." },
    { category: "MANUFACTURING", title: "Tổ trưởng sản xuất", topik: 2, exp: 36, edu: "HIGH_SCHOOL", sal: [12_000_000, 16_000_000], lang: "vi", desc: "Quản lý ca sản xuất 30 công nhân, báo cáo cho quản lý người Hàn." },
  ],
};

const SERVICE_TEMPLATES = [
  { title: "어학연수(D-4) 입학·비자 패키지", levels: ["LANG"], scope: ["CONSULT", "APPLY_PROXY", "VISA", "DORM", "PICKUP"], fee: [18_000_000, 30_000_000], desc: "Tư vấn chọn trường tiếng, nộp hồ sơ, xin visa D-4, hỗ trợ ký túc xá và đón sân bay." },
  { title: "학부 진학(D-2) 컨설팅", levels: ["BACHELOR"], scope: ["CONSULT", "TRANSLATION", "VISA"], fee: [12_000_000, 22_000_000], desc: "Tư vấn ngành, dịch công chứng hồ sơ, chuẩn bị phỏng vấn visa D-2." },
  { title: "대학원 진학(석·박사) 상담", levels: ["MASTER", "PHD"], scope: ["CONSULT", "TRANSLATION"], fee: [15_000_000, 25_000_000], desc: "Tư vấn chọn giáo sư hướng dẫn, viết kế hoạch nghiên cứu, hồ sơ học bổng." },
  { title: "어학연수→학부 연계 패키지", levels: ["LANG", "BACHELOR"], scope: ["CONSULT", "APPLY_PROXY", "VISA", "DORM"], fee: [25_000_000, 40_000_000], desc: "Lộ trình học tiếng 1 năm rồi chuyển tiếp lên đại học cùng trường." },
  { title: "TOPIK 준비반 + 진학 상담", levels: ["LANG", "BACHELOR"], scope: ["CONSULT"], fee: [5_000_000, 9_000_000], desc: "Lớp luyện TOPIK 3 tháng kèm tư vấn chọn trường miễn phí." },
];

const PROGRAM_TEMPLATES = [
  { level: "LANG", title: "한국어학당 정규과정", major: null, weeks: 10, tuition: [1_500_000, 1_800_000], funds: 10_000, topik: null, ielts: null, gpa: null },
  { level: "BACHELOR", title: "기계공학과", major: "기계공학", weeks: null, tuition: [3_800_000, 4_600_000], funds: 20_000, topik: 3, ielts: 5.5, gpa: null },
  { level: "BACHELOR", title: "경영학과", major: "경영학", weeks: null, tuition: [3_400_000, 4_000_000], funds: 20_000, topik: 3, ielts: 5.5, gpa: null },
  { level: "BACHELOR", title: "컴퓨터공학과", major: "컴퓨터공학", weeks: null, tuition: [4_000_000, 4_800_000], funds: 20_000, topik: 3, ielts: 6.0, gpa: null },
  { level: "MASTER", title: "국제통상학 석사", major: "국제통상", weeks: null, tuition: [4_500_000, 5_500_000], funds: 20_000, topik: 4, ielts: 6.0, gpa: 3.0 },
] as const;
const INTAKES = ["2027-03", "2027-06", "2027-09", "2027-12"];

// ───────── 후보자 ─────────
const LAST = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Vũ", "Đặng", "Bùi", "Đỗ", "Ngô"];
const MIDDLE = ["Văn", "Thị", "Minh", "Thanh", "Đức", "Ngọc", "Quang", "Thu"];
const FIRST = ["An", "Bình", "Châu", "Dũng", "Giang", "Hà", "Hải", "Hùng", "Lan", "Linh", "Long", "Mai", "Nam", "Phương", "Quân", "Sơn", "Trang", "Tuấn", "Vy", "Yến"];
const RESIDENCES = ["Hà Nội", "TP. Hồ Chí Minh", "Đà Nẵng", "Hải Phòng", "Cần Thơ", "Nghệ An", "Bắc Ninh", "Thái Bình"];

type Persona = { goals: string[]; edu: string; exp: [number, number]; cats: string[]; levels: string[]; skills: string[]; summary: string };
const PERSONAS: Persona[] = [
  { goals: ["JOB_KR"], edu: "HIGH_SCHOOL", exp: [24, 60], cats: ["MANUFACTURING", "WELDING"], levels: [], skills: ["CNC", "đọc bản vẽ", "hàn CO2"], summary: "Tôi có kinh nghiệm làm việc tại xưởng cơ khí, chăm chỉ, muốn sang Hàn Quốc làm việc lâu dài." },
  { goals: ["JOB_KR", "JOB_VN"], edu: "BACHELOR", exp: [12, 48], cats: ["IT", "ENGINEERING"], levels: [], skills: ["Java", "React", "SQL"], summary: "Kỹ sư phần mềm, đã làm dự án offshore cho khách hàng Hàn Quốc, đang học TOPIK." },
  { goals: ["JOB_VN"], edu: "COLLEGE", exp: [0, 24], cats: ["INTERPRETER", "OFFICE_ADMIN"], levels: [], skills: ["tiếng Hàn", "Excel", "dịch tài liệu"], summary: "Tốt nghiệp ngành ngôn ngữ Hàn, muốn làm phiên dịch tại công ty Hàn ở Việt Nam." },
  { goals: ["STUDY_LANG"], edu: "HIGH_SCHOOL", exp: [0, 6], cats: [], levels: ["LANG"], skills: [], summary: "Mới tốt nghiệp THPT, muốn du học tiếng Hàn một năm rồi học lên đại học." },
  { goals: ["STUDY_LANG", "STUDY_DEGREE"], edu: "HIGH_SCHOOL", exp: [0, 12], cats: [], levels: ["LANG", "BACHELOR"], skills: [], summary: "Em muốn học tiếng rồi vào ngành cơ khí hoặc công nghệ thông tin tại Hàn Quốc." },
  { goals: ["STUDY_DEGREE"], edu: "BACHELOR", exp: [12, 36], cats: [], levels: ["MASTER"], skills: ["nghiên cứu thị trường", "tiếng Anh"], summary: "Đã tốt nghiệp kinh tế, muốn học thạc sĩ thương mại quốc tế tại Hàn Quốc." },
];

async function main() {
  const password = process.env.DEMO_PASSWORD;
  if (!password) throw new Error("DEMO_PASSWORD 를 .env 에 설정하세요");
  const passwordHash = await hashPassword(password);

  async function org(email: string, name: string, data: Parameters<typeof db.organization.create>[0]["data"]) {
    const existing = await db.user.findUnique({ where: { email }, include: { memberships: true } });
    if (existing) return { id: existing.memberships[0].orgId, created: false };
    const user = await db.user.create({
      data: {
        email, name, role: "ORG_MEMBER", locale: "ko", passwordHash,
        memberships: { create: { role: "OWNER", org: { create: { ...(data as object), verifyStatus: "VERIFIED", reviewedAt: new Date() } as never } } },
      },
      include: { memberships: true },
    });
    return { id: user.memberships[0].orgId, created: true };
  }

  // 채용 공고 30: 한국 근무 18 + 베트남 근무 12
  const kr = await Promise.all(KR_COMPANIES.map(([n, r], i) => org(`sample.company.kr${i + 1}@example.com`, "채용 담당", { type: "COMPANY", nameKo: n, country: "KR", region: r, bizRegNo: `100-00-${10000 + i}` })));
  const vn = await Promise.all(VN_COMPANIES.map(([ko, local, r], i) => org(`sample.company.vn${i + 1}@example.com`, "HR", { type: "COMPANY", nameKo: ko, nameVi: local, nameEn: local, country: "VN", region: r, bizRegNo: `0100${200000 + i}` })));
  if (kr.some((o) => o.created) || vn.some((o) => o.created)) {
    const jobs = [];
    for (let i = 0; i < N; i++) {
      const inKr = i < 18;
      const t = inKr ? JOB_TEMPLATES.KR[i % JOB_TEMPLATES.KR.length] : JOB_TEMPLATES.VN[(i - 18) % JOB_TEMPLATES.VN.length];
      const o = inKr ? kr[i % kr.length] : vn[(i - 18) % vn.length];
      const region = inKr ? KR_COMPANIES[i % kr.length][1] : VN_COMPANIES[(i - 18) % vn.length][2];
      const [lo, hi] = t.sal;
      const salaryMin = Math.round((lo + rand() * (hi - lo) * 0.3) / 100_000) * 100_000;
      jobs.push({
        orgId: o.id, workCountry: inKr ? "KR" : "VN", title: t.title, category: t.category,
        visaTypes: "visas" in t ? [...t.visas] : [], minTopik: t.topik || null, minExperienceMonths: t.exp || null, minEdu: t.edu,
        salaryMin, salaryMax: hi, currency: inKr ? "KRW" : "VND", housing: inKr && rand() > 0.4, region,
        description: t.desc, descLang: ("lang" in t ? t.lang : "ko") as "ko" | "vi" | "en", status: "OPEN",
      });
    }
    await db.jobPosting.createMany({ data: jobs });
  }

  // 유학원 서비스 30: 유학원 6곳 × 5
  const ag = await Promise.all(AGENCIES.map(([ko, vi, r], i) => org(`sample.agency${i + 1}@example.com`, "Tư vấn viên", { type: "STUDY_AGENCY", nameKo: ko, nameVi: vi, country: "VN", region: r, bizRegNo: `0300${300000 + i}`, agencyLicenseNo: `DH-2026-${1000 + i}` })));
  if (ag.some((o) => o.created)) {
    const services = [];
    for (let i = 0; i < N; i++) {
      const a = i % AGENCIES.length;
      const t = SERVICE_TEMPLATES[Math.floor(i / AGENCIES.length) % SERVICE_TEMPLATES.length];
      const [lo, hi] = t.fee;
      services.push({
        orgId: ag[a].id, title: t.title, levels: [...t.levels], scope: [...t.scope],
        feeAmount: Math.round((lo + rand() * (hi - lo)) / 500_000) * 500_000, feeCurrency: "VND",
        consultLangs: rand() > 0.5 ? ["vi", "ko"] : ["vi", "ko", "en"], branches: [AGENCIES[a][2]], online: rand() > 0.35,
        description: t.desc, descLang: "vi" as const, status: "OPEN",
      });
    }
    await db.agencyService.createMany({ data: services });
  }

  // 대학 과정 30: 대학 6곳 × 5
  const un = await Promise.all(UNIVERSITIES.map(([n, r], i) => org(`sample.university${i + 1}@example.com`, "국제처", { type: "UNIVERSITY", nameKo: n, country: "KR", region: r, bizRegNo: `300-82-${20000 + i}`, ieqasCertified: rand() > 0.3 })));
  if (un.some((o) => o.created)) {
    const programs = [];
    for (let i = 0; i < N; i++) {
      const u = i % UNIVERSITIES.length;
      const t = PROGRAM_TEMPLATES[Math.floor(i / UNIVERSITIES.length) % PROGRAM_TEMPLATES.length];
      const [lo, hi] = t.tuition;
      programs.push({
        orgId: un[u].id, title: `${t.title} (${pick(INTAKES)} 입학)`, level: t.level, major: t.major, intake: pick(INTAKES),
        durationWeeks: t.weeks, minTopik: t.topik, minIelts: t.ielts, minGpa: t.gpa,
        tuitionKrwPerSem: Math.round((lo + rand() * (hi - lo)) / 50_000) * 50_000, dormKrwPerSem: int(8, 14) * 100_000, minFundsUsd: t.funds,
        scholarships: t.level === "LANG" ? [] : [{ name: "TOPIK 4급 이상 등록금 30% 감면" }],
        description: `${UNIVERSITIES[u][0]} ${t.title}. 외국인 전형, 한국어 또는 영어 성적 제출.`, descLang: "ko" as const, status: "OPEN",
      });
    }
    await db.universityProgram.createMany({ data: programs });
  }

  // 후보자 30
  let createdCandidates = 0;
  for (let i = 0; i < N; i++) {
    const email = `sample.candidate${i + 1}@example.com`;
    if (await db.user.findUnique({ where: { email } })) continue;
    const p = PERSONAS[i % PERSONAS.length];
    const name = `${pick(LAST)} ${pick(MIDDLE)} ${pick(FIRST)}`;
    const topik = rand() > 0.2 ? int(1, 5) : null;
    const ielts = p.levels.includes("MASTER") || rand() > 0.75 ? int(10, 14) / 2 : null;
    const wantsJob = p.goals.some((g) => g.startsWith("JOB"));
    const wantsStudy = p.goals.some((g) => g.startsWith("STUDY"));
    await db.user.create({
      data: {
        email, name, locale: "vi", role: "CANDIDATE", passwordHash,
        consents: { create: [{ kind: "PRIVACY", version: "2026-12" }, { kind: "CROSS_BORDER", version: "2026-12" }, ...(rand() > 0.15 ? [{ kind: "AI_PROCESSING", version: "2026-12" }] : [])] },
        candidate: {
          create: {
            birthDate: new Date(int(1994, 2007), int(0, 11), int(1, 28)), residence: pick(RESIDENCES), phone: `09${int(10000000, 99999999)}`,
            highestEdu: p.edu, experienceMonths: int(...p.exp), skills: p.skills, goals: p.goals,
            summary: p.summary, summaryLang: "vi", completeness: 0,
            jobPreference: wantsJob ? { create: { workCountries: p.goals.includes("JOB_KR") ? (p.goals.includes("JOB_VN") ? ["KR", "VN"] : ["KR"]) : ["VN"], jobCategories: p.cats } } : undefined,
            studyPreference: wantsStudy ? { create: { levels: p.levels, majors: [], regions: [], provableFundsUsd: int(5, 30) * 1000, gpa: p.levels.includes("MASTER") ? int(26, 38) / 10 : null } } : undefined,
            languageScores: {
              create: [
                ...(topik ? [{ test: topik >= 3 ? "TOPIK_II" : "TOPIK_I", level: topik, takenAt: new Date(2026, int(0, 10), int(1, 28)) }] : []),
                ...(ielts ? [{ test: "IELTS", score: ielts, takenAt: new Date(2026, int(0, 10), int(1, 28)) }] : []),
              ],
            },
          },
        },
      },
    });
    createdCandidates++;
  }

  const counts = await Promise.all([db.jobPosting.count(), db.agencyService.count(), db.universityProgram.count(), db.candidateProfile.count()]);
  console.log(`[seed:samples] candidates +${createdCandidates}. totals → jobs ${counts[0]}, agency services ${counts[1]}, programs ${counts[2]}, candidates ${counts[3]}`);
}

main().finally(() => db.$disconnect());
