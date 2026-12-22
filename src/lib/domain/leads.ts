// 공개 데이터 수집·검수 (Phase 9) — 순수 로직: 이름·금액·날짜 정규화, 상태 전이, 실행 주기
import { createHash } from "node:crypto";

export const LEAD_SOURCES = ["ACADEMYINFO", "KOTRA", "WORK24", "FEED", "RESEARCH"] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];
export const LEAD_KINDS = ["JOB", "NEWS", "UNIVERSITY", "COMPANY"] as const;
export type LeadKind = (typeof LEAD_KINDS)[number];
export const LEAD_STATUSES = ["NEW", "APPROVED", "INVITED", "JOINED", "DISMISSED", "EXPIRED"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const LEAD_INVITE_DAYS = 30;

/** 출처별 나머지 값. 연락처·담당자 이름은 넣지 않는다 */
export type LeadData = {
  salaryText?: string;
  salaryType?: string;
  salaryMin?: number | null; // 월급 기준 원
  salaryMax?: number | null;
  career?: string;
  minEdu?: string;
  industry?: string;
  schoolKind?: string;
  foundation?: string;
  address?: string;
  parent?: string;
  entry?: string;
  summary?: string;
  feed?: string;
};

export type LeadInput = {
  source: LeadSource;
  externalId: string;
  kind: LeadKind;
  title: string;
  orgName?: string | null;
  nameEn?: string | null;
  country?: string | null;
  region?: string | null;
  bizRegNo?: string | null;
  url?: string | null;
  data: LeadData;
  closesAt?: Date | null;
  publishedAt?: Date | null;
};

const HOUR = 3600_000;
/** 출처별 자동 수집 주기 */
export const SYNC_EVERY_MS: Record<LeadSource, number> = {
  ACADEMYINFO: 7 * 24 * HOUR,
  KOTRA: 30 * 24 * HOUR,
  WORK24: 12 * HOUR,
  FEED: HOUR,
  RESEARCH: 7 * 24 * HOUR,
};
/** 실패 뒤 다시 시도할 때까지 (출처 서버를 두드리지 않게) */
export const RETRY_MS = HOUR;
/** 이보다 오래 RUNNING이면 서버가 도중에 멈춘 것으로 본다 */
export const STALE_RUN_MS = 30 * 60_000;

/** 지금 돌릴 차례인가. lastOk: 마지막 성공 시작 시각, last: 마지막 실행 */
export function syncDue(source: LeadSource, lastOk: Date | null, last: { status: string; startedAt: Date } | null, now: Date) {
  if (last?.status === "RUNNING" && now.getTime() - last.startedAt.getTime() < STALE_RUN_MS) return false;
  if (last && last.status !== "OK" && now.getTime() - last.startedAt.getTime() < RETRY_MS) return false;
  return !lastOk || now.getTime() - lastOk.getTime() >= SYNC_EVERY_MS[source];
}

export const shortHash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 32);

/** 기관명 비교용: 공백·법인 표기·괄호·기호를 없앤다 */
export function normalizeName(s: string) {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/주식회사|유한회사|유한책임회사|\(주\)|\(유\)|㈜/g, "")
    .replace(/학교법인/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

export const normalizeBizNo = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

/** 공개 텍스트에 섞인 전화번호·이메일을 지운다 (개인 연락처를 저장하지 않기 위해) */
export function scrubContacts(s: string) {
  return s
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[…]")
    .replace(/(?<!\d)(?:\+?\d{1,3}[-. )]?)?\(?0?\d{1,3}\)?[-. ]\d{3,4}[-. ]\d{4}(?!\d)/g, "[…]")
    .replace(/(?<!\d)01[016789]\d{7,8}(?!\d)/g, "[…]");
}

/** E-9(고용허가제) 공고는 정부 경로로만 알선할 수 있어 공개·등록하지 않는다 */
export const mentionsE9 = (s: string) => /(?<![A-Za-z0-9])E\s?-?\s?9(?!\d)|고용\s?허가|비전문\s?취업/i.test(s);

/**
 * 고용24 임금을 월급(원)으로 바꾼다. 연봉은 ÷12, 시급은 월 209시간.
 * 명세에 단위가 없어, 연봉·월급이 10만 미만이면 만원 단위로 본다. 일급 등 환산할 수 없으면 null.
 */
export function monthlyKrw(type: string | undefined, raw: string | undefined): number | null {
  const n = Number((raw ?? "").replace(/[^\d]/g, ""));
  if (!n) return null;
  const t = type ?? "";
  const won = n < 100_000 ? n * 10_000 : n;
  if (t.includes("연봉")) return Math.round(won / 12);
  if (t.includes("월급")) return won;
  if (t.includes("시급")) return n * 209;
  return null;
}

/** "26-12-31", "2026-12-31", "20261231", "채용시까지  26-12-31" → 그날 끝(한국 시간). 날짜가 없으면 null */
export function parseKstDayEnd(s: string | undefined): Date | null {
  const m = (s ?? "").match(/(?<!\d)(\d{4}|\d{2})[-./]?(\d{2})[-./]?(\d{2})(?!\d)/);
  if (!m) return null;
  const y = m[1].length === 2 ? `20${m[1]}` : m[1];
  const d = new Date(`${y}-${m[2]}-${m[3]}T23:59:59+09:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 운영자가 할 수 있는 처리 */
export const LEAD_ACTIONS = ["APPROVE", "INVITE", "DRAFT", "DISMISS", "REOPEN"] as const;
export type LeadAction = (typeof LEAD_ACTIONS)[number];

type LeadLike = { kind: string; status: string; title: string; url: string | null; orgId: string | null; closesAt: Date | null; data?: unknown };

export function leadActions(l: LeadLike, now = new Date()): LeadAction[] {
  if (l.status === "DISMISSED") return ["REOPEN"];
  if (l.status === "EXPIRED") return [];
  const closed = l.closesAt !== null && l.closesAt < now;
  const e9 = l.kind === "JOB" && mentionsE9(`${l.title} ${(l.data as LeadData | undefined)?.summary ?? ""}`);
  const out: LeadAction[] = [];
  // 공고는 원문 링크로 공개, 소식은 '확인함'
  if ((l.kind === "JOB" || l.kind === "NEWS") && l.status !== "APPROVED" && !closed && !e9 && l.url) out.push("APPROVE");
  // 이미 가입한 기관의 공고면 그 기관 계정에 초안으로
  if (l.kind === "JOB" && l.orgId && l.status !== "JOINED" && !closed && !e9) out.push("DRAFT");
  // 아직 가입하지 않은 기관이면 등록 요청 링크 (소식은 어느 기관인지 정해져 있지 않다)
  if (l.kind !== "NEWS" && !l.orgId && !e9) out.push("INVITE");
  out.push("DISMISS");
  return out;
}

/**
 * 다시 수집했을 때의 상태. 검수한 뒤 제목·회사·링크가 바뀌었으면 다시 검수한다(검수한 내용만 공개).
 * 마감이 연장된 공고는 되살린다. 제외한 항목은 그대로 둔다.
 */
export function statusAfterSync(prev: { status: string; title: string; orgName: string | null; url: string | null }, next: LeadInput, now = new Date()): string {
  const open = !next.closesAt || next.closesAt >= now;
  if (!open) return ["JOINED", "DISMISSED"].includes(prev.status) ? prev.status : "EXPIRED";
  if (prev.status === "EXPIRED") return "NEW";
  const changed = prev.title !== next.title || prev.orgName !== (next.orgName ?? null) || prev.url !== (next.url ?? null);
  return prev.status === "APPROVED" && changed ? "NEW" : prev.status;
}

/** 붙여 넣은 인증대학 명단 → 학교 이름들 (줄·쉼표·가운뎃점·탭으로 구분, 번호·괄호 안 개수 제거) */
export function parseSchoolList(text: string): string[] {
  const names = text
    .split(/[\n,·ㆍ、;\t]+/)
    .map((s) => s.replace(/^\s*(?:[-•*○□▪]|\d+[.)])\s*/, "").replace(/\(\s*\d+\s*(?:개)?\s*(?:교)?\s*\)/g, "").trim())
    .filter((s) => s.length >= 2 && /대|원$|univ/i.test(s));
  return [...new Set(names)];
}

/** 명단의 이름("○○대", "○○대학교", "○○대학교(글로컬)")을 대학 목록과 맞춘다 */
export function matchSchools(names: string[], schools: { id: string; title: string; baseName: string }[]) {
  const key = (s: string) => normalizeName(s).replace(/대학교?$/, "대");
  const byFull = new Map<string, string[]>();
  const byBase = new Map<string, string[]>();
  for (const s of schools) {
    byFull.set(key(s.title), [...(byFull.get(key(s.title)) ?? []), s.id]);
    byBase.set(key(s.baseName), [...(byBase.get(key(s.baseName)) ?? []), s.id]);
  }
  const ids = new Set<string>();
  const unmatched: string[] = [];
  for (const n of names) {
    const hit = byFull.get(key(n)) ?? byBase.get(key(n)) ?? byBase.get(key(`국립${n}`));
    if (hit) for (const id of hit) ids.add(id);
    else unmatched.push(n);
  }
  return { ids: [...ids], unmatched };
}

/** http(s) 링크만 허용 (javascript: 등 차단) */
export function safeUrl(s: string | null | undefined): string | null {
  try {
    const u = new URL((s ?? "").trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** 구글 알리미 링크(google.com/url?…url=실제주소)를 실제 주소로 */
export function unwrapGoogle(url: string) {
  try {
    const u = new URL(url);
    if (/(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.pathname === "/url") return safeUrl(u.searchParams.get("url") ?? u.searchParams.get("q")) ?? url;
  } catch {}
  return url;
}

/** 서버가 접속하면 안 되는 주소 (사설망·루프백·링크로컬·메타데이터) */
export function isPrivateIp(ip: string): boolean {
  const v4 = ip.match(/^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/i);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19));
  }
  // IPv6는 전역 유니캐스트(2000::/3)만 허용
  return !/^[23][0-9a-f]{3}:/i.test(ip);
}
