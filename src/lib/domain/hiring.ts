// 채용 관리·후보자 검색 규칙 (CO-03, CO-04, CO-05) — 순수 함수
import { createHash } from "node:crypto";
import { COUNTRIES, EDU_LEVELS, JOB_CATEGORIES, STUDY_LEVELS, eduRank, isOneOf } from "@/lib/domain/catalog";

export const RECOMMENDATIONS = ["YES", "HOLD", "NO"] as const;
export type Recommendation = (typeof RECOMMENDATIONS)[number];
export const CRITERIA = ["skill", "communication", "fit"] as const;

export type EvalRow = { skill: number; communication: number; fit: number; recommendation: string };

/** 평가자들의 평균 (소수 첫째 자리)과 추천 의견 수 */
export function evaluationSummary(rows: readonly EvalRow[]) {
  if (rows.length === 0) return null;
  const avg = rows.reduce((a, r) => a + (r.skill + r.communication + r.fit) / 3, 0) / rows.length;
  const votes = { YES: 0, HOLD: 0, NO: 0 };
  for (const r of rows) if (isOneOf(RECOMMENDATIONS, r.recommendation)) votes[r.recommendation]++;
  return { avg: Math.round(avg * 10) / 10, count: rows.length, votes };
}

// ───────── 후보자 검색 ─────────

/** 기업은 취업 조건, 대학은 유학 조건으로 찾는다. 유학원·송출기관은 대상이 아니다 */
export const searchSideOf = (orgType: string): "JOB" | "STUDY" | null => (orgType === "COMPANY" ? "JOB" : orgType === "UNIVERSITY" ? "STUDY" : null);

export type CandidateFilters = {
  country?: string;
  category?: string;
  studyLevel?: string;
  minTopik?: number;
  minExp?: number;
  minEdu?: string;
  q?: string;
  verified?: boolean;
};

const int = (v: unknown, max: number) => {
  const n = Number(v);
  return typeof v === "string" && v !== "" && Number.isInteger(n) && n > 0 && n <= max ? n : undefined;
};

export function parseFilters(sp: Record<string, string | string[] | undefined>): CandidateFilters {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const pick = (list: readonly string[], v: string | undefined) => (isOneOf(list, v) ? v : undefined);
  return {
    country: pick(COUNTRIES, one("country")),
    category: pick(JOB_CATEGORIES, one("category")),
    studyLevel: pick(STUDY_LEVELS, one("studyLevel")),
    minTopik: int(one("minTopik"), 6),
    minExp: int(one("minExp"), 600),
    minEdu: pick(EDU_LEVELS, one("minEdu")),
    q: one("q")?.trim().slice(0, 60) || undefined,
    verified: one("verified") === "1" || undefined,
  };
}

export type SearchCandidate = {
  goals: string[];
  skills: string[];
  highestEdu: string | null;
  experienceMonths: number | null;
  eduVerifiedAt: Date | null;
  expVerifiedAt: Date | null;
  jobPreference: { workCountries: string[]; jobCategories: string[] } | null;
  studyPreference: { levels: string[]; majors: string[] } | null;
  languageScores: { test: string; level: number | null; verified: string }[];
};

export const topikOf = (c: Pick<SearchCandidate, "languageScores">, verifiedOnly = false) =>
  Math.max(0, ...c.languageScores.filter((s) => s.test.startsWith("TOPIK") && s.verified !== "REJECTED" && (!verifiedOnly || s.verified === "VERIFIED")).map((s) => s.level ?? 0));

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().normalize("NFC");

export function matchesFilters(c: SearchCandidate, side: "JOB" | "STUDY", f: CandidateFilters) {
  const jobGoals = ["JOB_KR", "JOB_VN"];
  const studyGoals = ["STUDY_LANG", "STUDY_DEGREE"];
  // 그 목표를 고른 사람만 나온다
  if (!c.goals.some((g) => (side === "JOB" ? jobGoals : studyGoals).includes(g))) return false;
  if (side === "JOB") {
    if (f.country && !(c.jobPreference?.workCountries ?? []).includes(f.country)) return false;
    if (f.category && !(c.jobPreference?.jobCategories ?? []).includes(f.category)) return false;
  } else if (f.studyLevel && !(c.studyPreference?.levels ?? []).includes(f.studyLevel)) return false;
  // '검증된 것만'이면 조건에 쓰인 값이 서류로 검증돼 있어야 한다
  if (f.minTopik && topikOf(c, f.verified) < f.minTopik) return false;
  if (f.minExp && ((c.experienceMonths ?? 0) < f.minExp || (f.verified && !c.expVerifiedAt))) return false;
  if (f.minEdu && (eduRank(c.highestEdu) < eduRank(f.minEdu) || (f.verified && !c.eduVerifiedAt))) return false;
  if (f.verified && !c.eduVerifiedAt && !c.expVerifiedAt && !c.languageScores.some((s) => s.verified === "VERIFIED")) return false;
  if (f.q) {
    const hay = fold([...c.skills, ...(side === "STUDY" ? (c.studyPreference?.majors ?? []) : [])].join(" \n "));
    if (!fold(f.q).split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}

/** 기관마다 다른 익명 번호 — 기관끼리 맞춰 봐도 같은 사람인지 알 수 없다 */
export const candidateAlias = (orgId: string, candidateId: string) => createHash("sha256").update(`${orgId}:${candidateId}`).digest("hex").slice(0, 5).toUpperCase();

// ───────── 지원 제안 (CO-04) ─────────

export const INVITE_VALID_DAYS = 14;
export const INVITES_PER_DAY = 30;

/** 화면에 보여 줄 상태: 기한이 지난 대기 제안은 EXPIRED */
export const inviteState = (i: { status: string; expiresAt: Date }, now = new Date()) => (i.status === "PENDING" && i.expiresAt <= now ? "EXPIRED" : i.status);
