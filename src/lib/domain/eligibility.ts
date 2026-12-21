// 적격성 규칙 엔진 — 순수 함수 (DB·프레임워크 의존 없음).
// 설계: docs/04-matching-engine.md §3-②
// HARD 미충족 → INELIGIBLE (지원 불가), SOFT 미충족·정보 없음 → NEEDS_ACTION (보완 필요, 지원 가능)
// AI 매칭(Phase 2)은 이 결과를 뒤집을 수 없다.
// 정책 값(금지 비자·HARD/SOFT 등)은 policy 인자로 받는다 — 운영자가 AD-03 화면에서 바꾼다 (기본값 = 기존 판정).

import { eduRank, isE7, normalizeVisa, type StudyLevel } from "./catalog";
import { DEFAULT_POLICY, type RulePolicy } from "./rulePolicy";

export type Severity = "HARD" | "SOFT";
export type Eligibility = "ELIGIBLE" | "NEEDS_ACTION" | "INELIGIBLE";

export type RuleCode =
  | "VISA_ALLOWED"
  | "VISA_STATUS"
  | "WORK_COUNTRY"
  | "MIN_EDU"
  | "MIN_EXPERIENCE"
  | "MIN_TOPIK"
  | "LANGUAGE_REQ"
  | "MIN_GPA"
  | "MIN_FUNDS"
  | "LEVEL_MATCH"
  | "CONSULT_LANG"
  | "BRANCH"
  | "AGENCY_PROXY"
  | "AGENCY_PARTNERSHIP"
  | "DELEGATION"
  | "KR_GRADUATE";

export type RuleResult = {
  code: RuleCode;
  severity: Severity;
  /** true: 충족, false: 미충족, null: 후보자 정보가 없어 판단 불가 */
  passed: boolean | null;
  /** 메시지 치환용 값 ({required}, {current}) */
  params: Record<string, string | number>;
};

export type Verdict = { status: Eligibility; results: RuleResult[] };

/** 규칙 판정에 쓰는 후보자 정보 (민감정보 제외) */
export type CandidateFacts = {
  locale: string;
  residence?: string | null;
  highestEdu?: string | null;
  experienceMonths?: number | null;
  topikLevel?: number | null;
  ieltsScore?: number | null;
  gpa?: number | null;
  provableFundsUsd?: number | null;
  workCountries?: string[];
  studyLevels?: string[];
  /** 현재 보유한 한국 체류 자격 (없으면 비움) */
  currentVisa?: string | null;
  /** 한국 대학(전문학사 이상) 졸업 또는 6개월 안 졸업 예정 — 본인 입력 */
  krGraduate?: boolean;
};

/** 한국 대학 졸업(예정) 여부: 학위가 있고 졸업 시점이 오늘부터 6개월 안이거나 지났으면 true */
export function isKrGraduate(level: string | null | undefined, gradDate: string | null | undefined, now = new Date(), windowMonths = DEFAULT_POLICY.krGradWindowMonths) {
  if (!level || !gradDate || !/^\d{4}-(0[1-9]|1[0-2])$/.test(gradDate)) return false;
  const [y, m] = gradDate.split("-").map(Number);
  const limit = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + windowMonths, 1));
  return Date.UTC(y, m - 1, 1) <= limit.getTime();
}

export type JobFacts = {
  workCountry: string;
  visaTypes: string[];
  minTopik?: number | null;
  minExperienceMonths?: number | null;
  minEdu?: string | null;
};

export type ProgramFacts = {
  level: string;
  minEdu?: string | null;
  minTopik?: number | null;
  minIelts?: number | null;
  minGpa?: number | null;
  minFundsUsd?: number | null;
};

export type AgencyServiceFacts = {
  levels: string[];
  consultLangs: string[];
  branches: string[];
  online: boolean;
};

const has = (v: unknown) => v !== null && v !== undefined && v !== "";

function check(
  code: RuleCode,
  severity: Severity,
  passed: boolean | null,
  params: Record<string, string | number> = {},
): RuleResult {
  return { code, severity, passed, params };
}

export function summarize(results: RuleResult[]): Verdict {
  let status: Eligibility = "ELIGIBLE";
  for (const r of results) {
    if (r.passed === false && r.severity === "HARD") return { status: "INELIGIBLE", results };
    if (r.passed !== true) status = "NEEDS_ACTION";
  }
  return { status, results };
}

function minEduRule(required: string, current: string | null | undefined, severity: Severity) {
  return check("MIN_EDU", severity, has(current) ? eduRank(current) >= eduRank(required) : null, {
    required,
    current: current ?? "",
  });
}

function topikRule(required: number, current: number | null | undefined, severity: Severity) {
  return check("MIN_TOPIK", severity, has(current) ? (current as number) >= required : null, {
    required,
    current: current ?? 0,
  });
}

export function evaluateJob(c: CandidateFacts, job: JobFacts, policy: RulePolicy = DEFAULT_POLICY): Verdict {
  const results: RuleResult[] = [];
  const sev = policy.severity;
  const STATUS_ONLY_VISAS = policy.statusOnlyVisas;

  if (job.workCountry === "KR") {
    const forbidden = job.visaTypes.filter((v) => policy.forbiddenVisas.includes(v));
    results.push(check("VISA_ALLOWED", "HARD", forbidden.length === 0 && job.visaTypes.length > 0, { visa: forbidden.join(", ") }));
    // 모든 비자가 '기존 체류 자격 필요' 유형이면 해당 자격을 가진 사람만 지원할 수 있다
    if (job.visaTypes.length > 0 && job.visaTypes.every((v) => v in STATUS_ONLY_VISAS)) {
      const accepted = [...new Set(job.visaTypes.flatMap((v) => STATUS_ONLY_VISAS[v]))];
      const current = normalizeVisa(c.currentVisa);
      results.push(check("VISA_STATUS", "HARD", accepted.includes(current), { required: job.visaTypes.join(", "), current }));
    }
    // 국내 대학 졸업(예정)자: D-10(구직)·E-7 전환 경로 안내 (F4/F5 → F1)
    if (c.krGraduate && job.visaTypes.some((v) => isE7(v) || v === "D-10")) {
      results.push(check("KR_GRADUATE", "SOFT", true, { visa: job.visaTypes.filter((v) => isE7(v) || v === "D-10").join(", ") }));
    }
  }

  if (c.workCountries && c.workCountries.length > 0) {
    results.push(check("WORK_COUNTRY", sev.WORK_COUNTRY, c.workCountries.includes(job.workCountry), { required: job.workCountry }));
  }

  if (has(job.minEdu)) {
    // 한국 근무 E-7 전용 공고(모든 비자가 E-7 계열)는 학력 요건을 HARD로 본다
    const e7Only = policy.e7MinEduHard && job.workCountry === "KR" && job.visaTypes.length > 0 && job.visaTypes.every(isE7);
    results.push(minEduRule(job.minEdu as string, c.highestEdu, e7Only ? "HARD" : sev.JOB_MIN_EDU));
  }

  if (has(job.minExperienceMonths) && (job.minExperienceMonths as number) > 0) {
    const required = job.minExperienceMonths as number;
    // E-7 공고: 국내 학위(전문학사 이상) 소지자는 경력 요건을 면제받는 경우가 많다 → 충족으로 본다
    const waived = policy.krGradExperienceWaiver && !!c.krGraduate && job.workCountry === "KR" && job.visaTypes.some(isE7);
    results.push(
      check("MIN_EXPERIENCE", sev.MIN_EXPERIENCE, waived ? true : has(c.experienceMonths) ? (c.experienceMonths as number) >= required : null, {
        required,
        current: c.experienceMonths ?? 0,
      }),
    );
  }

  if (has(job.minTopik) && (job.minTopik as number) > 0) results.push(topikRule(job.minTopik as number, c.topikLevel, sev.MIN_TOPIK));

  return summarize(results);
}

export function evaluateProgram(c: CandidateFacts, p: ProgramFacts, policy: RulePolicy = DEFAULT_POLICY): Verdict {
  const results: RuleResult[] = [];
  const level = p.level as StudyLevel;
  const sev = policy.severity;

  if (c.studyLevels && c.studyLevels.length > 0) {
    results.push(check("LEVEL_MATCH", sev.LEVEL_MATCH, c.studyLevels.includes(level), { required: level }));
  }

  results.push(minEduRule((p.minEdu as string) || policy.defaultMinEdu[level] || "HIGH_SCHOOL", c.highestEdu, sev.PROGRAM_MIN_EDU));

  // 어학 요건: TOPIK 또는 IELTS 중 하나만 충족하면 된다
  const needTopik = has(p.minTopik) && (p.minTopik as number) > 0;
  const needIelts = has(p.minIelts) && (p.minIelts as number) > 0;
  if (needTopik || needIelts) {
    const topikOk = needTopik && has(c.topikLevel) ? (c.topikLevel as number) >= (p.minTopik as number) : null;
    const ieltsOk = needIelts && has(c.ieltsScore) ? (c.ieltsScore as number) >= (p.minIelts as number) : null;
    const passed = topikOk === true || ieltsOk === true ? true : topikOk === null && ieltsOk === null ? null : false;
    results.push(
      check("LANGUAGE_REQ", sev.LANGUAGE_REQ, passed, {
        required: [needTopik ? `TOPIK ${p.minTopik}` : "", needIelts ? `IELTS ${p.minIelts}` : ""].filter(Boolean).join(" / "),
      }),
    );
  }

  if (has(p.minGpa) && (p.minGpa as number) > 0) {
    results.push(
      check("MIN_GPA", sev.MIN_GPA, has(c.gpa) ? (c.gpa as number) >= (p.minGpa as number) : null, {
        required: p.minGpa as number,
        current: c.gpa ?? 0,
      }),
    );
  }

  if (has(p.minFundsUsd) && (p.minFundsUsd as number) > 0) {
    results.push(
      check("MIN_FUNDS", sev.MIN_FUNDS, has(c.provableFundsUsd) ? (c.provableFundsUsd as number) >= (p.minFundsUsd as number) : null, {
        required: p.minFundsUsd as number,
        current: c.provableFundsUsd ?? 0,
      }),
    );
  }

  return summarize(results);
}

export function evaluateAgencyService(c: CandidateFacts, s: AgencyServiceFacts, policy: RulePolicy = DEFAULT_POLICY): Verdict {
  const results: RuleResult[] = [];
  const sev = policy.severity;

  const levelPassed = c.studyLevels && c.studyLevels.length > 0 ? s.levels.some((l) => c.studyLevels!.includes(l)) : null;
  results.push(check("LEVEL_MATCH", sev.AGENCY_LEVEL, levelPassed, { required: s.levels.join(", ") }));

  results.push(check("CONSULT_LANG", sev.CONSULT_LANG, s.consultLangs.includes(c.locale), { required: s.consultLangs.join(", ") }));

  if (!s.online && s.branches.length > 0) {
    const residence = (c.residence ?? "").trim().toLowerCase();
    const passed = residence ? s.branches.some((b) => b.trim().toLowerCase() === residence) : null;
    results.push(check("BRANCH", sev.BRANCH, passed, { required: s.branches.join(", ") }));
  }

  return summarize(results);
}

// ───────── F5: 유학원 대행 지원 (docs/04 §3-② 표) ─────────

export type ProxyFacts = {
  /** 과정이 유학원 대행 지원을 받는지 */
  acceptsAgencyApplications: boolean;
  /** 유학원과 과정 대학의 제휴가 ACTIVE인지 */
  partnershipActive: boolean;
  /** 학생이 이 유학원에 대행을 위임했는지 (철회하지 않음) */
  delegated: boolean;
};

/** 과정 적격성 판정에 F5 HARD 규칙(대행 허용·제휴·위임)을 더한다 */
export function evaluateProxy(base: Verdict, f: ProxyFacts): Verdict {
  return summarize([
    check("AGENCY_PROXY", "HARD", f.acceptsAgencyApplications),
    check("AGENCY_PARTNERSHIP", "HARD", f.partnershipActive),
    check("DELEGATION", "HARD", f.delegated),
    ...base.results,
  ]);
}
