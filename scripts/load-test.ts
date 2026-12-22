// 대량 사용 점검: npm run test:load            → 임시 DB를 만들고 재고 지운다
//                 npm run test:load -- --keep  → DB를 남긴다 (화면 속도를 따로 잴 때)
// DATABASE_URL이 가리키는 로컬 PostgreSQL에 kb_load DB만 새로 만든다. 개발·운영 데이터는 읽지도 쓰지도 않는다.
import "dotenv/config";
import { execFileSync } from "node:child_process";
import { Client } from "pg";

const CANDIDATES = Number(process.env.LOAD_CANDIDATES ?? 10_000);
const JOBS = Number(process.env.LOAD_JOBS ?? 1_400);
const PROGRAMS = Number(process.env.LOAD_PROGRAMS ?? 500);
const SERVICES = Number(process.env.LOAD_SERVICES ?? 100);
const ORGS = 200;

const base = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)) throw new Error(`로컬 DB에서만 실행합니다 (지금: ${base.hostname})`);
const urlOf = (name: string) => {
  const u = new URL(base);
  u.pathname = `/${name}`;
  u.search = "";
  return u.toString();
};
const run = async (url: string, ...sql: string[]) => {
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    for (const s of sql) await c.query(s);
  } finally {
    await c.end();
  }
};

const pick = (list: string[], by: string) => `(ARRAY[${list.map((x) => `'${x}'`).join(",")}])[1 + (${by}) % ${list.length}]`;
const LONG = "repeat('채용 상세 설명과 근무 조건, 지원 방법을 적은 글입니다. Mô tả công việc. ', 25)";
// 임베딩 자리(384차원 float32). 값의 뜻은 없고 계산량만 실제와 같다
const VECTOR = (by: string) => `decode((SELECT string_agg(${pick(["0000803d", "000080bd", "0000003d", "000000bd", "0000c03c"], `(${by}) * 7 + k * k + k`)}, '') FROM generate_series(1, 384) k), 'hex')`;

async function seed(url: string) {
  await run(
    url,
    `INSERT INTO "Organization" (id,type,"nameKo",country,region,"bizRegNo","verifyStatus",plan,"updatedAt")
     SELECT 'loadorg'||i, (CASE WHEN i%10<7 THEN 'COMPANY' WHEN i%10<9 THEN 'UNIVERSITY' ELSE 'STUDY_AGENCY' END)::"OrgType", '기관 '||i, ${pick(["KR", "VN"], "i")}, '서울', 'B'||i, 'VERIFIED', CASE WHEN i%20=0 THEN 'PRO' ELSE 'FREE' END, now() FROM generate_series(1,${ORGS}) i`,
    `INSERT INTO "JobPosting" (id,"orgId","workCountry",title,category,"visaTypes","minTopik","minExperienceMonths","minEdu","salaryMin","salaryMax",currency,region,description,"descLang",status,"closesAt","publishedAt","createdAt","updatedAt")
     SELECT 'loadjob0000'||i, 'loadorg'||(1+(i%20)*10), CASE WHEN i%3=0 THEN 'VN' ELSE 'KR' END, '공고 '||i, ${pick(["IT", "MANUFACTURING", "SERVICE", "OFFICE"], "i")}, CASE WHEN i%3=0 THEN '{}'::text[] ELSE ARRAY['E-7-1','E-7-4'] END, NULLIF(i%5,0), NULLIF((i%4)*12,0), NULL, 2000000+i*500, NULL, 'KRW', '경기', ${LONG}, 'ko', 'OPEN', now()+(i%90+1)*interval '1 day', now()-i*interval '1 minute', now()-i*interval '1 minute', now() FROM generate_series(1,${JOBS}) i`,
    `INSERT INTO "UniversityProgram" (id,"orgId",title,level,major,intake,"minTopik","tuitionKrwPerSem",description,"descLang",status,"createdAt","publishedAt","updatedAt")
     SELECT 'loadprog0000'||i, 'loadorg'||(7+(i%20)*10), '과정 '||i, ${pick(["LANG", "BACHELOR", "MASTER"], "i")}, '전공 '||(i%40), '2027-09', NULLIF(i%5,0), 3000000, ${LONG}, 'ko', 'OPEN', now()-i*interval '1 minute', now(), now() FROM generate_series(1,${PROGRAMS}) i`,
    `INSERT INTO "AgencyService" (id,"orgId",title,levels,scope,"feeAmount","feeCurrency","consultLangs",branches,description,"descLang",status,"createdAt","publishedAt","updatedAt")
     SELECT 'loadserv0000'||i, 'loadorg'||(9+(i%20)*10), '상담 '||i, ARRAY['LANG','BACHELOR'], ARRAY['CONSULT'], 1000, 'USD', ARRAY['vi'], ARRAY['Hà Nội'], ${LONG}, 'ko', 'OPEN', now()-i*interval '1 minute', now(), now() FROM generate_series(1,${SERVICES}) i`,
    `INSERT INTO "User" (id,email,"passwordHash",name,role,"updatedAt") SELECT 'loaduser'||i, 'load'||i||'@load.test', 'x', 'U'||i, 'CANDIDATE', now() FROM generate_series(1,${CANDIDATES}) i`,
    `INSERT INTO "CandidateProfile" (id,"userId","birthDate","highestEdu","experienceMonths",skills,goals,summary,"summaryLang","cvText",completeness,"updatedAt")
     SELECT 'loadcand'||i, 'loaduser'||i, date '1995-01-01'+(i%3000), ${pick(["HIGH_SCHOOL", "COLLEGE", "BACHELOR", "MASTER"], "i")}, (i%8)*12, ARRAY['skill'||(i%50),'excel'], CASE WHEN i%2=0 THEN ARRAY['JOB_KR','JOB_VN'] ELSE ARRAY['STUDY_LANG','STUDY_DEGREE'] END, '자기소개 '||i, 'vi', ${LONG}, 80, now()-i*interval '1 minute' FROM generate_series(1,${CANDIDATES}) i`,
    `INSERT INTO "JobPreference" ("candidateId","workCountries","jobCategories") SELECT 'loadcand'||i, ARRAY['KR','VN'], ARRAY[${pick(["IT", "MANUFACTURING", "SERVICE", "OFFICE"], "i/2")}] FROM generate_series(1,${CANDIDATES}) i WHERE i%2=0`,
    `INSERT INTO "StudyPreference" ("candidateId",levels,majors,regions,"provableFundsUsd",gpa) SELECT 'loadcand'||i, ARRAY[${pick(["LANG", "BACHELOR", "MASTER"], "i")}], ARRAY['전공 '||(i%40)], '{}', 12000, 3.2 FROM generate_series(1,${CANDIDATES}) i WHERE i%2=1`,
    `INSERT INTO "LanguageScore" (id,"candidateId",test,level,"takenAt",verified) SELECT 'loadls'||i, 'loadcand'||i, 'TOPIK_II', 1+i%6, now()-interval '90 days', 'VERIFIED' FROM generate_series(1,${CANDIDATES}) i`,
  );
  const { EMBED_MODEL } = await import("../src/lib/matching/embedding");
  const emb = (type: string, id: string, n: number) => `INSERT INTO "Embedding" (id,"entityType","entityId",model,"textHash",vector,"updatedAt") SELECT 'emb${id}'||i, '${type}', '${id}'||i, '${EMBED_MODEL}', 'x', ${VECTOR("i")}, now() FROM generate_series(1,${n}) i`;
  await run(url, emb("CANDIDATE", "loadcand", CANDIDATES), emb("JOB", "loadjob0000", JOBS), emb("UNIV_PROGRAM", "loadprog0000", PROGRAMS), emb("AGENCY_SERVICE", "loadserv0000", SERVICES), "ANALYZE");
}

async function main() {
  const url = urlOf("kb_load");
  await run(urlOf("postgres"), "DROP DATABASE IF EXISTS kb_load WITH (FORCE)", "CREATE DATABASE kb_load");
  process.env.DATABASE_URL = url;
  try {
    execFileSync("npx", ["prisma", "migrate", "deploy"], { env: process.env, stdio: "pipe" });
    console.log(`후보자 ${CANDIDATES}명, 공고 ${JOBS + PROGRAMS + SERVICES}건을 만듭니다…`);
    await seed(url);
    const { runCandidateMatching, runOrgMatching } = await import("../src/lib/matching/engine");
    const { shareWithOrgs } = await import("../src/lib/matching/live");
    const { getOpportunity, listPublicJobs } = await import("../src/lib/opportunities");
    const { searchCandidates } = await import("../src/lib/candidateSearch");
    const { db } = await import("../src/lib/db");
    const time = async (name: string, limitMs: number, fn: () => Promise<unknown>) => {
      const ms: number[] = [];
      let out: unknown;
      for (let i = 0; i < 4; i++) {
        const t = performance.now();
        out = await fn();
        ms.push(performance.now() - t);
      }
      const typical = Math.round(ms.slice(1).sort((a, b) => a - b)[1]); // 첫 번은 준비 시간이라 뺀다
      const ok = typical <= limitMs;
      if (!ok) process.exitCode = 1;
      console.log(`${ok ? "✓" : "✗"} ${name}: ${typical}ms (기준 ${limitMs}ms) ${typeof out === "string" ? out : ""}`);
    };
    const job = (await getOpportunity("JOB", "loadjob00001"))!;
    await time("후보자 한 명의 추천", 1500, async () => `${(await runCandidateMatching("loaduser100"))?.count}건`);
    await time("공고 하나의 후보자 추천", 4000, async () => `${(await runOrgMatching(job)).count}명`);
    // 가장 오래된 쪽(예전에는 상한에 걸려 빠지던 자료)도 보이는지
    const last = await runCandidateMatching(`loaduser${CANDIDATES}`);
    console.log(`  가장 오래된 후보자 추천 ${last?.count ?? 0}건`);
    await time("바뀐 후보자를 기관에 전달", 6000, async () => void (await shareWithOrgs("loadcand100")));
    await time("후보자 검색", 800, async () => `${(await searchCandidates("JOB", {} as Parameters<typeof searchCandidates>[1], 1)).total}명`);
    await time("공고 목록", 300, async () => void (await listPublicJobs({})));
    // 규칙 편집 화면의 영향 미리보기
    const { policyImpact } = await import("../src/lib/domain/ruleImpact");
    const { profileInclude, toCandidateFacts } = await import("../src/lib/candidate");
    const { allPublicOpportunities } = await import("../src/lib/matching/engine");
    const { policy } = await import("../src/lib/rules");
    await time("규칙 변경 영향 미리보기", 6000, async () => {
      const [ps, opps] = await Promise.all([db.candidateProfile.findMany({ include: { ...profileInclude, user: { select: { locale: true } } }, take: 2000 }), allPublicOpportunities()]);
      policyImpact(ps.map((p) => toCandidateFacts(p, p.user.locale)), opps.map((o) => ({ type: o.type, id: o.data.id, title: o.data.title, data: o.data })) as never, policy(), policy());
    });
    console.log(`  메모리 최대 ${Math.round(process.resourceUsage().maxRSS / 1024)}MB`);
    await db.$disconnect();
  } finally {
    if (process.argv.includes("--keep")) console.log("kb_load DB를 남겼습니다.");
    else await run(urlOf("postgres"), "DROP DATABASE IF EXISTS kb_load WITH (FORCE)");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
