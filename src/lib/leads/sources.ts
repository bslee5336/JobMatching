import "server-only";
import { db } from "@/lib/db";
import { aiConfigured } from "@/lib/ai/claude";
import { researchNews } from "@/lib/ai/research";
import type { LeadInput, LeadSource } from "@/lib/domain/leads";
import { getApi, getPublicUrl, SourceError } from "./http";
import { dataGoError, latestEdition, latestYear, parseFeed, parseForeignStudents, parseKotra, parseUniversities, parseWork24, work24Error, type OdcloudDocs } from "./parse";

// 출처별 수집. 공식 API만 쓴다 (채용 사이트·SNS 크롤링은 하지 않는다).
// - ACADEMYINFO 대학알리미 대학 기본 정보·학생 현황: data.go.kr 15158963, 15158684 (이용허락범위 제한 없음)
// - KOTRA 해외진출기업: data.go.kr 15034787 (공공누리 1유형, 출처표시)
// - WORK24 고용24 채용정보 Open API (work24.go.kr에서 따로 인증키 발급)

const BASIC = "https://apis.data.go.kr/B340014/BasicInformationService_2";
const STUDENT = "https://apis.data.go.kr/B340014/StudentService";
const KOTRA_NS = "15034787/v1";
const WORK24 = "https://www.work24.go.kr/cm/openApi/call/wk/callOpenApiSvcInfo210L01.do";

/** 포털은 인코딩된 키와 디코딩된 키를 함께 준다. 어느 쪽을 넣어도 되게 맞춘다 */
function dataGoKey() {
  const k = (process.env.DATA_GO_KR_KEY ?? "").trim();
  try {
    return k.includes("%") ? decodeURIComponent(k) : k;
  } catch {
    return k;
  }
}
const work24Key = () => (process.env.WORK24_API_KEY ?? "").trim();
const DEFAULT_KEYWORDS = ["베트남", "외국인 유학생", "외국인 채용"];
export function work24Keywords() {
  const ks = (process.env.WORK24_KEYWORDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return ks.length ? ks.slice(0, 10) : DEFAULT_KEYWORDS;
}

/** 지금 쓸 수 있는 출처인가 (인증키·설정) */
export async function sourceReady(s: LeadSource): Promise<boolean> {
  if (s === "ACADEMYINFO" || s === "KOTRA") return dataGoKey() !== "";
  if (s === "WORK24") return work24Key() !== "";
  if (s === "FEED") return (await db.feedSource.count({ where: { active: true } })) > 0;
  return aiConfigured() && process.env.LEADS_RESEARCH === "on";
}

async function dataGo(base: string, op: string, params: Record<string, string | number>) {
  const r = await getApi(`${base}/${op}`, { serviceKey: dataGoKey(), ...params });
  const err = dataGoError(r.text);
  if (err) throw new SourceError(`${op}: ${err}`);
  return r.text;
}

async function academyInfo(): Promise<LeadInput[]> {
  const year = latestYear(await dataGo(BASIC, "getComparisonPubYear", { pageNo: 1, numOfRows: 100 }));
  if (!year) throw new SourceError("getComparisonPubYear: no year");
  const leads: LeadInput[] = [];
  for (let page = 1; page <= 10; page++) {
    const xml = await dataGo(BASIC, "getUniversityCode", { svyYr: year, pageNo: page, numOfRows: 999 });
    leads.push(...parseUniversities(xml));
    if (page * 999 >= Number(xml.match(/<totalCount>\s*(\d+)/)?.[1] ?? 0)) break;
  }
  return leads;
}

/** 유학생 수는 학교마다 한 번씩 물어야 해서 한 번에 조금씩 채운다 (하루 호출 한도 보호) */
const FOREIGN_BATCH = 200;
export async function fillForeignStudents() {
  const year = latestYear(await dataGo(BASIC, "getComparisonPubYear", { pageNo: 1, numOfRows: 100 }));
  if (!year) return 0;
  const todo = await db.externalLead.findMany({
    where: { source: "ACADEMYINFO", OR: [{ foreignYear: null }, { foreignYear: { lt: year } }] },
    orderBy: [{ ieqasDegree: "desc" }, { ieqasLang: "desc" }, { id: "asc" }],
    select: { id: true, externalId: true },
    take: FOREIGN_BATCH,
  });
  let n = 0;
  for (let i = 0; i < todo.length; i += 4) {
    await Promise.all(
      todo.slice(i, i + 4).map(async (s) => {
        const count = parseForeignStudents(await dataGo(STUDENT, "getComparisonForeignStudentCrntSt", { schlId: s.externalId, svyYr: year, pageNo: 1, numOfRows: 10 }));
        // 값이 없는 학교도 연도를 남겨 다시 묻지 않는다
        await db.externalLead.update({ where: { id: s.id }, data: { foreignYear: year, foreignStudents: count } });
        n++;
      }),
    );
  }
  return n;
}

async function kotra(): Promise<LeadInput[]> {
  const docs = await getApi("https://infuser.odcloud.kr/oas/docs", { namespace: KOTRA_NS });
  let latest: ReturnType<typeof latestEdition> = null;
  try {
    latest = latestEdition(JSON.parse(docs.text) as OdcloudDocs);
  } catch {}
  if (!latest) throw new SourceError("KOTRA: edition not found");
  const rows: Record<string, unknown>[] = [];
  const perPage = 1000;
  for (let page = 1; page <= 50; page++) {
    const r = await getApi(`https://api.odcloud.kr/api${latest.path}`, { serviceKey: dataGoKey(), page, perPage, returnType: "JSON" });
    let body: { data?: Record<string, unknown>[]; totalCount?: number; msg?: string } = {};
    try {
      body = JSON.parse(r.text);
    } catch {}
    if (!r.ok || !Array.isArray(body.data)) throw new SourceError(`KOTRA: HTTP ${r.status} ${body.msg ?? ""}`.trim());
    rows.push(...body.data);
    if (body.data.length === 0 || page * perPage >= (body.totalCount ?? 0)) break;
  }
  return parseKotra(rows);
}

async function work24(): Promise<LeadInput[]> {
  const byId = new Map<string, LeadInput>();
  for (const keyword of work24Keywords()) {
    for (let page = 1; page <= 3; page++) {
      const r = await getApi(WORK24, { authKey: work24Key(), callTp: "L", returnType: "XML", startPage: page, display: 100, regDate: "M-1", keyword });
      const err = work24Error(r.text);
      if (err) throw new SourceError(`WORK24: ${err}`);
      const { total, items } = parseWork24(r.text);
      for (const i of items) byId.set(i.externalId, i);
      if (page * 100 >= total) break;
    }
  }
  return [...byId.values()];
}

/** 피드 하나가 실패해도 나머지는 읽는다. 전부 실패하면 오류 */
async function feeds(): Promise<LeadInput[]> {
  const list = await db.feedSource.findMany({ where: { active: true }, take: 50 });
  const out = new Map<string, LeadInput>();
  let failed = 0;
  for (const f of list) {
    try {
      for (const i of parseFeed(await getPublicUrl(f.url), f)) out.set(i.externalId, i);
      await db.feedSource.update({ where: { id: f.id }, data: { lastOkAt: new Date(), lastError: null } });
    } catch (e) {
      failed++;
      await db.feedSource.updateMany({ where: { id: f.id }, data: { lastError: (e instanceof Error ? e.message : String(e)).slice(0, 300) } });
    }
  }
  if (list.length > 0 && failed === list.length) throw new SourceError("all feeds failed");
  return [...out.values()];
}

export const FETCHERS: Record<LeadSource, () => Promise<LeadInput[]>> = { ACADEMYINFO: academyInfo, KOTRA: kotra, WORK24: work24, FEED: feeds, RESEARCH: () => researchNews() };
