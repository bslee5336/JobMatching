// 출처별 응답 → LeadInput. 네트워크를 쓰지 않는 순수 함수 (테스트 대상).
import { monthlyKrw, normalizeBizNo, normalizeName, parseKstDayEnd, safeUrl, scrubContacts, shortHash, unwrapGoogle, type LeadInput } from "@/lib/domain/leads";
import { blocks, plain, value } from "./xml";

/** data.go.kr 게이트웨이·기관 오류. 정상 코드(00)면 null */
export function dataGoError(xml: string): string | null {
  const reason = value(xml, "returnReasonCode");
  if (reason) return `${reason} ${value(xml, "returnAuthMsg") || value(xml, "errMsg")}`.trim();
  const code = value(xml, "resultCode");
  if (code && !/^0+$/.test(code)) return `${code} ${value(xml, "resultMsg")}`.trim();
  return code ? null : "unexpected response";
}

/** 대학알리미 공시연도 목록 → 가장 최근 */
export function latestYear(xml: string): number | null {
  const ys = blocks(xml, "item").map((i) => Number(value(i, "yearVal"))).filter((y) => y > 2000 && y < 2100);
  return ys.length ? Math.max(...ys) : null;
}

/** 대학 코드조회 → 대학 목록. 유학비자(D-2) 대상이 아닌 원격·사이버·사내대학은 뺀다 */
export function parseUniversities(xml: string): LeadInput[] {
  const out: LeadInput[] = [];
  for (const i of blocks(xml, "item")) {
    const id = value(i, "schlId");
    const base = value(i, "schlKrnNm");
    const full = value(i, "schlFullNm") || base;
    const kind = value(i, "schlKndNm");
    const div = value(i, "schlDivNm");
    if (!id || !full || /사이버|디지털대|원격|방송통신|사내대학/.test(`${full} ${kind} ${div}`)) continue;
    out.push({
      source: "ACADEMYINFO",
      externalId: id,
      kind: "UNIVERSITY",
      title: full,
      orgName: base || full,
      country: "KR",
      region: value(i, "znNm") || null,
      url: null,
      data: { schoolKind: [div, kind].filter((v, n, a) => v && a.indexOf(v) === n).join(" · ") || undefined, foundation: value(i, "estbDivNm") || undefined },
    });
  }
  return out;
}

/** 외국인 학생 현황 한 학교 → 학생 수 */
export function parseForeignStudents(xml: string): number | null {
  const raw = blocks(xml, "item").map((i) => value(i, "indctVal1")).find((v) => v !== "");
  if (raw === undefined) return null;
  const n = Number(raw.replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n) : null;
}

export type OdcloudDocs = { paths?: Record<string, { get?: { summary?: string } }> };

/** odcloud 문서에서 가장 최근 판(…_YYYYMMDD)의 경로. 해마다 주소가 바뀌므로 매번 찾는다 */
export function latestEdition(docs: OdcloudDocs): { path: string; edition: string } | null {
  let best: { path: string; edition: string } | null = null;
  for (const [path, v] of Object.entries(docs.paths ?? {})) {
    const edition = v.get?.summary?.match(/_(\d{8})$/)?.[1];
    if (edition && (!best || edition > best.edition)) best = { path, edition };
  }
  return best;
}

type KotraRow = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** KOTRA 해외진출기업 → 베트남 진출 기업만 */
export function parseKotra(rows: KotraRow[]): LeadInput[] {
  const seen = new Set<string>();
  const out: LeadInput[] = [];
  for (const r of rows) {
    if (!str(r["진출국가"]).replace(/\s/g, "").includes("베트남")) continue;
    const ko = str(r["기업명국문"]);
    const en = str(r["기업명영문"]);
    const name = ko || en;
    if (!name) continue;
    const externalId = shortHash(`VN|${normalizeName(ko)}|${normalizeName(en)}`);
    if (seen.has(externalId)) continue;
    seen.add(externalId);
    const office = str(r["관할무역관"]).replace(/무역관$/, "");
    out.push({
      source: "KOTRA",
      externalId,
      kind: "COMPANY",
      title: name,
      orgName: name,
      nameEn: en || null,
      country: "VN",
      region: office || null,
      data: {
        address: str(r["주소"]) || undefined,
        parent: str(r["모기업명"]) || undefined,
        entry: [str(r["진출형태"]), str(r["투자형태"])].filter(Boolean).join(" · ") || undefined,
        industry: [str(r["업종대분류"]), str(r["업종중분류"])].filter(Boolean).join(" · ") || undefined,
      },
    });
  }
  return out;
}

export function work24Error(xml: string): string | null {
  const e = value(xml, "error") || value(xml, "message");
  if (e && !xml.includes("<wantedRoot")) return plain(e).slice(0, 200);
  return xml.includes("<wantedRoot") ? null : "unexpected response";
}

/** 고용24 채용정보 목록. 상세주소·담당자 정보는 저장하지 않는다 */
export function parseWork24(xml: string): { total: number; items: LeadInput[] } {
  const items: LeadInput[] = [];
  for (const w of blocks(xml, "wanted")) {
    const id = value(w, "wantedAuthNo");
    const title = scrubContacts(plain(value(w, "title")));
    if (!id || !title) continue;
    const type = value(w, "salTpNm");
    const min = monthlyKrw(type, value(w, "minSal"));
    const max = monthlyKrw(type, value(w, "maxSal"));
    items.push({
      source: "WORK24",
      externalId: id,
      kind: "JOB",
      title: title.slice(0, 200),
      orgName: plain(value(w, "company")) || null,
      country: "KR",
      region: plain(value(w, "region")) || null,
      bizRegNo: normalizeBizNo(value(w, "busino")) || null,
      url: safeUrl(value(w, "wantedInfoUrl")),
      closesAt: parseKstDayEnd(value(w, "closeDt")),
      publishedAt: parseKstDayEnd(value(w, "regDt")),
      data: {
        salaryText: [type, plain(value(w, "sal"))].filter(Boolean).join(" ") || undefined,
        salaryType: type || undefined,
        salaryMin: min,
        salaryMax: max !== null && min !== null && max >= min ? max : null,
        career: value(w, "career") || undefined,
        minEdu: value(w, "minEdubg") || undefined,
        industry: plain(value(w, "indTpNm")) || undefined,
      },
    });
  }
  return { total: Number(value(xml, "total")) || items.length, items };
}

/** RSS 2.0 · Atom. 키워드가 있으면 하나라도 들어 있는 글만 */
export function parseFeed(xml: string, feed: { name: string; keywords: string[] }): LeadInput[] {
  const atom = !/<(rss|rdf:RDF)[\s>]/i.test(xml) && /<feed[\s>]/i.test(xml);
  const entries = blocks(xml, atom ? "entry" : "item");
  if (entries.length === 0 && !/<(rss|rdf:RDF|feed)[\s>]/i.test(xml)) throw new Error("not an RSS or Atom feed");
  const out: LeadInput[] = [];
  const keys = feed.keywords.map((k) => k.toLowerCase()).filter(Boolean);
  for (const e of entries.slice(0, 100)) {
    const title = scrubContacts(plain(value(e, "title"))).slice(0, 300);
    const href = atom
      ? (e.match(/<link(?![^>]*rel=["'](?!alternate))[^>]*href=["']([^"']+)["']/i)?.[1] ?? "").replace(/&amp;/g, "&")
      : value(e, "link") || value(e, "guid");
    const link = safeUrl(href);
    if (!title || !link) continue;
    const url = unwrapGoogle(link);
    const summary = scrubContacts(plain(value(e, "description") || value(e, "summary") || value(e, "content"))).slice(0, 500);
    if (keys.length && !keys.some((k) => `${title} ${summary}`.toLowerCase().includes(k))) continue;
    const at = new Date(value(e, "pubDate") || value(e, "published") || value(e, "updated") || value(e, "dc:date"));
    out.push({
      source: "FEED",
      externalId: shortHash(url),
      kind: "NEWS",
      title,
      url,
      publishedAt: Number.isNaN(at.getTime()) ? null : at,
      data: { summary: summary || undefined, feed: feed.name },
    });
  }
  return out;
}
