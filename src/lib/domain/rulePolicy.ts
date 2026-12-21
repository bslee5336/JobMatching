// 적격성 규칙 설정 (AD-03, Phase 6) — 순수 함수.
// 판정 로직(무엇을 비교하는지)은 코드에 두고, 정책이 바뀌는 값(금지 비자, 체류 자격 전환, 기본 학력, 규칙의 HARD/SOFT,
// 국내 졸업생 우대, 어학 기간 추정)만 운영자가 화면에서 바꾼다. 값은 RulePolicy 테이블에 버전으로 쌓인다.
import { z } from "zod";
import { EDU_LEVELS, KR_VISA_TYPES, STUDY_LEVELS } from "./catalog";

/** HARD/SOFT를 바꿀 수 있는 규칙. 비자 금지·체류 자격·F5 대행 규칙은 법적 요건이라 항상 HARD (편집 대상 아님) */
export const TUNABLE_RULES = [
  "JOB_MIN_EDU",
  "MIN_EXPERIENCE",
  "MIN_TOPIK",
  "WORK_COUNTRY",
  "PROGRAM_MIN_EDU",
  "LEVEL_MATCH",
  "LANGUAGE_REQ",
  "MIN_GPA",
  "MIN_FUNDS",
  "AGENCY_LEVEL",
  "CONSULT_LANG",
  "BRANCH",
] as const;
export type TunableRule = (typeof TUNABLE_RULES)[number];

const edu = z.enum(EDU_LEVELS);
const sev = z.enum(["HARD", "SOFT"]);
/** 비자 코드 표기 (E-9, E-7-3, D-10 …) */
const VISA = /^[A-Z]-\d{1,2}(-\d)?$/;

export const RulePolicySchema = z.object({
  /** 한국 근무 공고에 둘 수 없는 비자 (E-9: 정부 간 EPS로만 알선) */
  forbiddenVisas: z.array(z.string().regex(VISA)).min(1).max(20),
  /** 이미 그 체류 자격(또는 전환 가능한 자격)이 있어야 받는 비자 → 인정되는 현재 자격 */
  statusOnlyVisas: z.record(z.string().regex(VISA), z.array(z.string().regex(VISA)).min(1).max(10)),
  /** 대학 과정별 최소 학력 기본값 (과정에 따로 적지 않았을 때) */
  defaultMinEdu: z.object({ LANG: edu, BACHELOR: edu, MASTER: edu, PHD: edu }),
  /** 규칙별 HARD(지원 불가) / SOFT(보완 필요) */
  severity: z.object({
    JOB_MIN_EDU: sev,
    MIN_EXPERIENCE: sev,
    MIN_TOPIK: sev,
    WORK_COUNTRY: sev,
    PROGRAM_MIN_EDU: sev,
    LEVEL_MATCH: sev,
    LANGUAGE_REQ: sev,
    MIN_GPA: sev,
    MIN_FUNDS: sev,
    AGENCY_LEVEL: sev,
    CONSULT_LANG: sev,
    BRANCH: sev,
  }),
  /** E-7 전용 공고(모든 비자가 E-7 계열)는 학력 요건을 HARD로 */
  e7MinEduHard: z.boolean(),
  /** 국내 대학 졸업(예정)자는 E-7 공고 경력 요건을 충족으로 본다 */
  krGradExperienceWaiver: z.boolean(),
  /** 졸업 예정을 졸업생으로 보는 기간(개월) */
  krGradWindowMonths: z.number().int().min(0).max(24),
  /** 진학 경로 추정: 어학당 몇 학기에 TOPIK 1급이 오르는지 (안내용 추정치) */
  termsPerTopikLevel: z.number().min(0.5).max(6),
  /** 어학당 1학기 길이(개월, 안내용) */
  monthsPerTerm: z.number().int().min(1).max(6),
});
export type RulePolicy = z.infer<typeof RulePolicySchema>;

/** 코드에 있던 기존 값 (Phase 1~5와 같은 판정). DB에 설정이 없거나 읽지 못하면 이 값을 쓴다 */
export const DEFAULT_POLICY: RulePolicy = {
  forbiddenVisas: ["E-9"],
  statusOnlyVisas: {
    "F-2": ["F-2"],
    "F-4": ["F-4"],
    "F-5": ["F-5"],
    "F-6": ["F-6"],
    "H-2": ["H-2"],
    "D-10": ["D-10", "D-2"],
    "E-7-4": ["E-7-4", "E-9", "E-10", "H-2"],
  },
  defaultMinEdu: { LANG: "HIGH_SCHOOL", BACHELOR: "HIGH_SCHOOL", MASTER: "BACHELOR", PHD: "MASTER" },
  severity: {
    JOB_MIN_EDU: "SOFT",
    MIN_EXPERIENCE: "SOFT",
    MIN_TOPIK: "SOFT",
    WORK_COUNTRY: "SOFT",
    PROGRAM_MIN_EDU: "HARD",
    LEVEL_MATCH: "SOFT",
    LANGUAGE_REQ: "SOFT",
    MIN_GPA: "SOFT",
    MIN_FUNDS: "SOFT",
    AGENCY_LEVEL: "HARD",
    CONSULT_LANG: "SOFT",
    BRANCH: "SOFT",
  },
  e7MinEduHard: true,
  krGradExperienceWaiver: true,
  krGradWindowMonths: 6,
  termsPerTopikLevel: 2,
  monthsPerTerm: 3,
};

/** 저장된 값 읽기: 빠진 칸은 기본값으로 채우고, 형식이 틀리면 기본값 (판정이 멈추지 않게) */
export function parsePolicy(raw: unknown): RulePolicy {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const merged = {
    ...DEFAULT_POLICY,
    ...r,
    defaultMinEdu: { ...DEFAULT_POLICY.defaultMinEdu, ...((r.defaultMinEdu as object) ?? {}) },
    severity: { ...DEFAULT_POLICY.severity, ...((r.severity as object) ?? {}) },
  };
  const p = RulePolicySchema.safeParse(merged);
  return p.success ? p.data : DEFAULT_POLICY;
}

/** 운영자 폼 → 정책 (검증 실패면 오류 칸 이름) */
export function policyFromForm(get: (k: string) => string | null, getAll: (k: string) => string[]): { ok: true; policy: RulePolicy } | { ok: false; field: string } {
  const visaList = (s: string) =>
    s
      .split(/[\s,]+/)
      .map((v) => v.trim().toUpperCase())
      .filter(Boolean);
  const statusOnly: Record<string, string[]> = {};
  for (const line of (get("statusOnlyVisas") ?? "").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z]-[\d-]+)\s*[:=]\s*(.+)$/);
    if (!line.trim()) continue;
    if (!m) return { ok: false, field: "statusOnlyVisas" };
    statusOnly[m[1].toUpperCase()] = visaList(m[2]);
  }
  const candidate = {
    forbiddenVisas: visaList(getAll("forbiddenVisas").join(",") || (get("forbiddenVisasText") ?? "")),
    statusOnlyVisas: statusOnly,
    defaultMinEdu: Object.fromEntries(STUDY_LEVELS.map((l) => [l, get(`minEdu_${l}`) ?? ""])),
    severity: Object.fromEntries(TUNABLE_RULES.map((r) => [r, get(`sev_${r}`) ?? ""])),
    e7MinEduHard: get("e7MinEduHard") === "1",
    krGradExperienceWaiver: get("krGradExperienceWaiver") === "1",
    krGradWindowMonths: Number(get("krGradWindowMonths")),
    termsPerTopikLevel: Number(get("termsPerTopikLevel")),
    monthsPerTerm: Number(get("monthsPerTerm")),
  };
  const p = RulePolicySchema.safeParse(candidate);
  if (!p.success) return { ok: false, field: String(p.error.issues[0]?.path[0] ?? "invalid") };
  // 공고 등록 화면에서 고를 수 있는 비자를 전부 금지하면 한국 공고를 올릴 수 없다
  if (KR_VISA_TYPES.every((v) => p.data.forbiddenVisas.includes(v))) return { ok: false, field: "forbiddenVisas" };
  return { ok: true, policy: p.data };
}

/** 두 정책의 차이 (화면 표시용): 바뀐 칸 이름 목록 */
export function changedFields(a: RulePolicy, b: RulePolicy): string[] {
  const out: string[] = [];
  const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
  if (!same([...a.forbiddenVisas].sort(), [...b.forbiddenVisas].sort())) out.push("forbiddenVisas");
  const keys = new Set([...Object.keys(a.statusOnlyVisas), ...Object.keys(b.statusOnlyVisas)]);
  for (const k of keys) if (!same([...(a.statusOnlyVisas[k] ?? [])].sort(), [...(b.statusOnlyVisas[k] ?? [])].sort())) out.push(`statusOnlyVisas.${k}`);
  for (const l of STUDY_LEVELS) if (a.defaultMinEdu[l] !== b.defaultMinEdu[l]) out.push(`defaultMinEdu.${l}`);
  for (const r of TUNABLE_RULES) if (a.severity[r] !== b.severity[r]) out.push(`severity.${r}`);
  for (const k of ["e7MinEduHard", "krGradExperienceWaiver", "krGradWindowMonths", "termsPerTopikLevel", "monthsPerTerm"] as const) if (a[k] !== b[k]) out.push(k);
  return out;
}

export const statusOnlyText = (p: RulePolicy) =>
  Object.entries(p.statusOnlyVisas)
    .map(([k, v]) => `${k}: ${v.join(", ")}`)
    .join("\n");
