// 매칭 특징 추출 — 순수 함수 (DB·네트워크 의존 없음)
// 설계: docs/04-matching-engine.md §3-③, §3-④, §5
// - AI에 넘기는 후보자 정보는 화이트리스트 필드만 (이름·나이·연락처·거주지·성별 없음)
// - 사전 점수(prefilter): 직무 적합 40, 어학 30, 지역·조건 20, 성장 경로 10
// - AI를 쓸 수 없을 때(키 없음·동의 없음·오류)는 사전 점수와 규칙 기반 이유로 대체한다

import { semanticBonus } from "./embedding";
import ko from "@/dictionaries/ko.json";
import vi from "@/dictionaries/vi.json";
import en from "@/dictionaries/en.json";
import { isE7 } from "@/lib/domain/catalog";
import type { CandidateFacts, RuleResult, Verdict } from "@/lib/domain/eligibility";

export const LANGS = ["ko", "vi", "en"] as const;
export type Lang = (typeof LANGS)[number];
const DICTS = { ko, vi, en } as const;

/** 이유(reason)가 참조할 수 있는 후보자 필드. Guard는 이 목록 밖의 필드를 버린다. */
export const CANDIDATE_FIELDS = [
  "edu.highest",
  "experience.months",
  "skills",
  "language.topik",
  "language.ielts",
  "pref.goals",
  "pref.workCountries",
  "pref.jobCategories",
  "pref.minSalary",
  "pref.studyLevels",
  "pref.majors",
  "study.fundsUsd",
  "study.gpa",
  "summary",
] as const;
export type CandidateField = (typeof CANDIDATE_FIELDS)[number];

export type CandidateAiFacts = Record<CandidateField, string | number | string[] | null>;

/** 매칭에 쓰는 후보자 정보 원본 (DB에서 읽어 만든다) */
export type CandidateMatchInput = CandidateFacts & {
  goals: string[];
  skills: string[];
  summary: string | null;
  jobCategories: string[];
  minSalary: number | null;
  salaryCurrency: string | null;
  majors: string[];
};

export function toAiFacts(c: CandidateMatchInput): CandidateAiFacts {
  return {
    "edu.highest": c.highestEdu ?? null,
    "experience.months": c.experienceMonths ?? null,
    skills: c.skills,
    "language.topik": c.topikLevel ?? null,
    "language.ielts": c.ieltsScore ?? null,
    "pref.goals": c.goals,
    "pref.workCountries": c.workCountries ?? [],
    "pref.jobCategories": c.jobCategories,
    "pref.minSalary": c.minSalary ? `${c.minSalary} ${c.salaryCurrency ?? ""}`.trim() : null,
    "pref.studyLevels": c.studyLevels ?? [],
    "pref.majors": c.majors,
    "study.fundsUsd": c.provableFundsUsd ?? null,
    "study.gpa": c.gpa ?? null,
    // 자기소개는 데이터로만 취급한다. 길이 제한으로 비용과 주입 면적을 줄인다.
    summary: c.summary ? c.summary.slice(0, 600) : null,
  };
}

export const hasValue = (v: CandidateAiFacts[CandidateField]) =>
  v !== null && v !== "" && !(Array.isArray(v) && v.length === 0);

// ───────── 기회 ─────────

export type OppMatchInput =
  | {
      type: "JOB";
      id: string;
      title: string;
      orgName: string;
      category: string;
      workCountry: string;
      region: string | null;
      visaTypes: string[];
      minTopik: number | null;
      minExperienceMonths: number | null;
      minEdu: string | null;
      salaryMin: number | null;
      salaryMax: number | null;
      currency: string | null;
      housing: boolean;
      description: string;
    }
  | {
      type: "AGENCY_SERVICE";
      id: string;
      title: string;
      orgName: string;
      levels: string[];
      scope: string[];
      feeAmount: number | null;
      feeCurrency: string | null;
      consultLangs: string[];
      branches: string[];
      online: boolean;
      description: string;
    }
  | {
      type: "UNIV_PROGRAM";
      id: string;
      title: string;
      orgName: string;
      level: string;
      major: string | null;
      intake: string | null;
      minTopik: number | null;
      minIelts: number | null;
      minGpa: number | null;
      minFundsUsd: number | null;
      tuitionKrwPerSem: number | null;
      region: string | null;
      description: string;
    };

/** AI에 넘기는 기회 요약 (기관 연락처 등은 없음) */
export function oppSummary(o: OppMatchInput) {
  const { description, ...rest } = o;
  return { ...rest, description: description.slice(0, 500) };
}

/** 규칙 엔진이 문제로 본 항목 (미충족 또는 정보 없음) */
export const openIssues = (v: Verdict) => v.results.filter((r) => r.passed !== true);

// ───────── 사전 점수 ─────────

export type ScoreParts = { fit: number; language: number; conditions: number; growth: number };

const ratio = (cur: number | null | undefined, req: number | null | undefined) =>
  !req ? 1 : cur == null ? 0.3 : Math.min(1, cur / req);

/** similarity: 로컬 임베딩 의미 유사도(없으면 null) — fit에 최대 8점 가점 (docs/04, Phase 5) */
export function prefilterScore(c: CandidateMatchInput, o: OppMatchInput, verdict: Verdict, similarity: number | null = null): { score: number; parts: ScoreParts } {
  const parts: ScoreParts = { fit: 0, language: 0, conditions: 0, growth: 0 };
  const text = `${o.title} ${o.description}`.toLowerCase();
  const skillHits = c.skills.filter((s) => s.length > 1 && text.includes(s.toLowerCase())).length;

  if (o.type === "JOB") {
    parts.fit = c.jobCategories.includes(o.category) ? 32 : c.jobCategories.length === 0 ? 16 : 6;
    parts.fit += Math.min(8, skillHits * 4);
    if (o.minExperienceMonths) parts.fit = Math.round(parts.fit * (0.6 + 0.4 * ratio(c.experienceMonths, o.minExperienceMonths)));
    parts.language = o.minTopik ? Math.round(30 * ratio(c.topikLevel, o.minTopik)) : 18 + Math.min(12, (c.topikLevel ?? 0) * 3);
    const wantsCountry = (c.workCountries ?? []).includes(o.workCountry);
    parts.conditions = (wantsCountry ? 12 : 0) + (o.housing ? 3 : 0);
    if (c.minSalary && o.salaryMax && c.salaryCurrency === o.currency) parts.conditions += o.salaryMax >= c.minSalary ? 5 : 0;
    else parts.conditions += 3;
    parts.growth = o.workCountry === "KR" && o.visaTypes.some(isE7) ? 10 : o.workCountry === "KR" ? 7 : 5;
    // 국내 대학 졸업(예정)자 × D-10·E-7 공고: 유학 → 취업 연결 경로 (F4/F5 → F1)
    if (c.krGraduate && o.workCountry === "KR" && o.visaTypes.some((v) => isE7(v) || v === "D-10")) parts.growth += 6;
  } else if (o.type === "UNIV_PROGRAM") {
    const levels = c.studyLevels ?? [];
    parts.fit = levels.includes(o.level) ? 32 : levels.length === 0 ? 12 : 4;
    if (o.major && c.majors.some((m) => o.major!.toLowerCase().includes(m.toLowerCase()) || m.toLowerCase().includes(o.major!.toLowerCase()))) parts.fit += 8;
    else parts.fit += Math.min(8, skillHits * 4);
    const lang = Math.max(ratio(c.topikLevel, o.minTopik), o.minIelts ? ratio(c.ieltsScore, o.minIelts) : 0);
    parts.language = o.minTopik || o.minIelts ? Math.round(30 * lang) : 18 + Math.min(12, (c.topikLevel ?? 0) * 3);
    parts.conditions = Math.round(14 * ratio(c.provableFundsUsd, o.minFundsUsd)) + (o.minGpa ? Math.round(6 * ratio(c.gpa, o.minGpa)) : 6);
    parts.growth = o.level === "LANG" ? 6 : 10;
  } else {
    const levels = c.studyLevels ?? [];
    const overlap = o.levels.filter((l) => levels.includes(l)).length;
    parts.fit = overlap > 0 ? 34 + Math.min(6, (overlap - 1) * 3) : 8;
    parts.language = o.consultLangs.includes(c.locale) ? 30 : 15;
    parts.conditions = (o.online ? 10 : 0) + (c.residence && o.branches.includes(c.residence) ? 10 : o.online ? 4 : 0);
    parts.growth = o.scope.length >= 4 ? 10 : 6;
  }

  // fit 상한(40)은 넘지 않게 — 의미 유사도는 보조 신호
  parts.fit = Math.min(40, parts.fit + semanticBonus(similarity));
  let score = parts.fit + parts.language + parts.conditions + parts.growth;
  if (verdict.status === "NEEDS_ACTION") score -= 8;
  return { score: Math.max(0, Math.min(100, score)), parts };
}

// ───────── 규칙 기반 이유 (AI를 쓰지 않을 때) ─────────

export type Reason = { field: CandidateField; ko: string; vi: string; en: string };
export type GapAction = { ruleId: string; ko: string; vi: string; en: string };

function each(fn: (lang: Lang) => string): Omit<Reason, "field"> {
  return { ko: fn("ko"), vi: fn("vi"), en: fn("en") };
}

const T = {
  category: { ko: "희망 직무({v})와 일치", vi: "Đúng ngành nghề mong muốn ({v})", en: "Matches your preferred job ({v})" },
  country: { ko: "희망 근무 국가와 일치", vi: "Đúng quốc gia làm việc mong muốn", en: "Matches your preferred work country" },
  topik: { ko: "TOPIK {c}급으로 요구 수준({r}급) 충족", vi: "TOPIK cấp {c} đáp ứng yêu cầu (cấp {r})", en: "TOPIK level {c} meets the requirement (level {r})" },
  exp: { ko: "경력 {c}개월로 요구 경력({r}개월) 충족", vi: "{c} tháng kinh nghiệm đáp ứng yêu cầu ({r} tháng)", en: "{c} months of experience meets the requirement ({r} months)" },
  skills: { ko: "보유 기술({v})이 공고 내용과 관련", vi: "Kỹ năng ({v}) liên quan đến công việc", en: "Your skills ({v}) are relevant" },
  level: { ko: "희망 과정({v})과 일치", vi: "Đúng chương trình mong muốn ({v})", en: "Matches your preferred program ({v})" },
  funds: { ko: "재정 증빙 USD {c}로 기준(USD {r}) 충족", vi: "Chứng minh tài chính USD {c} đáp ứng mức USD {r}", en: "Proof of funds USD {c} meets USD {r}" },
  consult: { ko: "내 언어로 상담 가능", vi: "Có tư vấn bằng ngôn ngữ của bạn", en: "Consultation available in your language" },
} as const;

const fill = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w)\}/g, (_, k) => String(p[k] ?? ""));

export function ruleReasons(c: CandidateMatchInput, o: OppMatchInput, verdict: Verdict): Reason[] {
  const out: Reason[] = [];
  const passed = (code: string) => verdict.results.some((r) => r.code === code && r.passed === true);
  if (o.type === "JOB") {
    if (c.jobCategories.includes(o.category))
      out.push({ field: "pref.jobCategories", ...each((l) => fill(T.category[l], { v: (DICTS[l].enums.jobCategory as Record<string, string>)[o.category] ?? o.category })) });
    if (o.minTopik && passed("MIN_TOPIK")) out.push({ field: "language.topik", ...each((l) => fill(T.topik[l], { c: c.topikLevel ?? 0, r: o.minTopik! })) });
    if (o.minExperienceMonths && passed("MIN_EXPERIENCE"))
      out.push({ field: "experience.months", ...each((l) => fill(T.exp[l], { c: c.experienceMonths ?? 0, r: o.minExperienceMonths! })) });
    if ((c.workCountries ?? []).includes(o.workCountry)) out.push({ field: "pref.workCountries", ...each((l) => T.country[l]) });
  } else if (o.type === "UNIV_PROGRAM") {
    if ((c.studyLevels ?? []).includes(o.level))
      out.push({ field: "pref.studyLevels", ...each((l) => fill(T.level[l], { v: (DICTS[l].enums.studyLevel as Record<string, string>)[o.level] ?? o.level })) });
    if (o.minTopik && passed("LANGUAGE_REQ") && (c.topikLevel ?? 0) >= o.minTopik)
      out.push({ field: "language.topik", ...each((l) => fill(T.topik[l], { c: c.topikLevel ?? 0, r: o.minTopik! })) });
    if (o.minFundsUsd && passed("MIN_FUNDS")) out.push({ field: "study.fundsUsd", ...each((l) => fill(T.funds[l], { c: c.provableFundsUsd ?? 0, r: o.minFundsUsd! })) });
  } else {
    const hit = o.levels.find((x) => (c.studyLevels ?? []).includes(x));
    if (hit) out.push({ field: "pref.studyLevels", ...each((l) => fill(T.level[l], { v: (DICTS[l].enums.studyLevel as Record<string, string>)[hit] ?? hit })) });
    if (o.consultLangs.includes(c.locale)) out.push({ field: "pref.goals", ...each((l) => T.consult[l]) });
  }
  const text = `${o.title} ${o.description}`.toLowerCase();
  const hits = c.skills.filter((s) => s.length > 1 && text.includes(s.toLowerCase()));
  if (hits.length) out.push({ field: "skills", ...each((l) => fill(T.skills[l], { v: hits.slice(0, 3).join(", ") })) });
  return out.slice(0, 3);
}

/** 보완점: 규칙 엔진 결과를 그대로 저장한다 (화면에서 사전 메시지로 번역) */
export type StoredGap = Pick<RuleResult, "code" | "severity" | "passed" | "params"> & { action?: Omit<GapAction, "ruleId"> };
export function ruleGaps(v: Verdict): StoredGap[] {
  return openIssues(v).map(({ code, severity, passed, params }) => ({ code, severity, passed, params }));
}
