// AI-08 진학 경로 설계 — 순수 함수.
// 후보자 정보 × 공개 학위과정으로 경로를 만든다:
//   ① 지금 바로 지원할 수 있는 학위과정
//   ② 어학 요건만(또는 어학 + 보완 가능한 요건) 모자란 학위과정 → 어학과정(가능하면 Pathway 패키지)을 거쳐 가는 경로, 예상 학기 수
//   ③ 그 밖의 이유로 지금은 갈 수 없는 과정 (학력 등)
// 예상 학기 수는 정책 값(termsPerTopikLevel, 운영자 편집)으로 계산한 '안내용 추정치'다. 합격·비자를 보장하지 않는다.
import { evaluateProgram, type CandidateFacts, type ProgramFacts, type RuleCode, type RuleResult } from "./eligibility";
import { DEFAULT_POLICY, type RulePolicy } from "./rulePolicy";

export type PlanProgram = ProgramFacts & { id: string; title: string; orgId: string; orgName: string; major?: string | null; intake?: string | null; tuitionKrwPerSem?: number | null };
export type PlanPathway = { id: string; title: string; langProgramId: string; degreeProgramId: string; minTopik: number | null };

export type LangOption = { kind: "PATHWAY"; pathwayId: string; programId: string; title: string; orgName: string } | { kind: "LANG"; programId: string; title: string; orgName: string; sameSchool: boolean };

export type Step = { code: RuleCode; params: Record<string, string | number> };

export type DirectRoute = { program: PlanProgram; status: "ELIGIBLE" | "NEEDS_ACTION"; steps: Step[] };
export type LanguageRoute = {
  program: PlanProgram;
  /** 목표 TOPIK과 지금 급수 (TOPIK 요건이 없고 IELTS만 있으면 null) */
  targetTopik: number | null;
  currentTopik: number;
  estTerms: number | null;
  estMonths: number | null;
  options: LangOption[];
  /** 어학 말고 함께 보완할 것 (GPA·재정 등) */
  steps: Step[];
};
export type BlockedRoute = { program: PlanProgram; steps: Step[] };

export type StudyPlan = { direct: DirectRoute[]; viaLanguage: LanguageRoute[]; blocked: BlockedRoute[]; langCourses: number };

const failed = (r: RuleResult) => r.passed === false;
const step = (r: RuleResult): Step => ({ code: r.code, params: r.params });
const LANG_CODES: RuleCode[] = ["LANGUAGE_REQ", "MIN_TOPIK"];

/** 목표 급수까지 어학당 학기 수 (추정) */
export function estimateTerms(current: number, target: number, policy: RulePolicy = DEFAULT_POLICY) {
  const gap = Math.max(0, target - current);
  return Math.ceil(gap * policy.termsPerTopikLevel);
}

export function planStudyPath(c: CandidateFacts, programs: PlanProgram[], pathways: PlanPathway[], policy: RulePolicy = DEFAULT_POLICY, limit = 6): StudyPlan {
  const langPrograms = programs.filter((p) => p.level === "LANG");
  // 희망 과정에 학위 수준이 있으면 그 수준만, 어학연수만 골랐거나 비어 있으면 모든 학위과정 (어학 → 학위 경로를 보여 주려고)
  const wanted = (c.studyLevels ?? []).filter((l) => l !== "LANG");
  const degrees = programs.filter((p) => p.level !== "LANG" && (wanted.length === 0 || wanted.includes(p.level)));
  const current = c.topikLevel ?? 0;
  // 지원할 수 있는 어학과정 (학력 등 HARD 요건 통과)
  const openLang = langPrograms.filter((p) => !evaluateProgram(c, p, policy).results.some((r) => failed(r) && r.severity === "HARD" && r.code !== "LEVEL_MATCH"));
  const byId = new Map(programs.map((p) => [p.id, p]));

  const direct: DirectRoute[] = [];
  const viaLanguage: LanguageRoute[] = [];
  const blocked: BlockedRoute[] = [];

  for (const p of degrees) {
    const v = evaluateProgram(c, p, policy);
    // 희망 과정 일치(LEVEL_MATCH)는 위에서 고른 수준으로 이미 반영했다
    const fails = v.results.filter((r) => failed(r) && r.code !== "LEVEL_MATCH");
    const langFail = fails.filter((r) => LANG_CODES.includes(r.code));
    const otherHard = fails.filter((r) => !LANG_CODES.includes(r.code) && r.severity === "HARD");
    const otherSoft = fails.filter((r) => !LANG_CODES.includes(r.code) && r.severity === "SOFT");

    if (otherHard.length > 0) {
      blocked.push({ program: p, steps: otherHard.map(step) });
      continue;
    }
    if (langFail.length === 0) {
      const unknown = v.results.filter((r) => r.passed === null);
      direct.push({ program: p, status: otherSoft.length || unknown.length ? "NEEDS_ACTION" : "ELIGIBLE", steps: [...otherSoft, ...unknown].map(step) });
      continue;
    }
    // 어학이 모자람: 패키지(이 학위과정으로 이어지는 Pathway) → 같은 학교 어학과정 → 다른 어학과정
    const pkgs = pathways.filter((w) => w.degreeProgramId === p.id && openLang.some((l) => l.id === w.langProgramId));
    const target = pkgs.find((w) => w.minTopik)?.minTopik ?? p.minTopik ?? null;
    const options: LangOption[] = [
      ...pkgs.map((w) => ({ kind: "PATHWAY" as const, pathwayId: w.id, programId: w.langProgramId, title: w.title, orgName: byId.get(w.langProgramId)?.orgName ?? p.orgName })),
      ...openLang
        .filter((l) => !pkgs.some((w) => w.langProgramId === l.id))
        .map((l) => ({ kind: "LANG" as const, programId: l.id, title: l.title, orgName: l.orgName, sameSchool: l.orgId === p.orgId }))
        .sort((a, b) => Number(b.sameSchool) - Number(a.sameSchool)),
    ].slice(0, 3);
    const terms = target ? estimateTerms(current, target, policy) : null;
    viaLanguage.push({
      program: p,
      targetTopik: target,
      currentTopik: current,
      estTerms: terms,
      estMonths: terms === null ? null : terms * policy.monthsPerTerm,
      options,
      steps: otherSoft.map(step),
    });
  }

  const order = { ELIGIBLE: 0, NEEDS_ACTION: 1 };
  direct.sort((a, b) => order[a.status] - order[b.status] || a.steps.length - b.steps.length);
  // 패키지가 있는 경로, 짧은 경로 먼저
  viaLanguage.sort((a, b) => Number(b.options[0]?.kind === "PATHWAY") - Number(a.options[0]?.kind === "PATHWAY") || (a.estTerms ?? 99) - (b.estTerms ?? 99) || a.steps.length - b.steps.length);
  return { direct: direct.slice(0, limit), viaLanguage: viaLanguage.slice(0, limit), blocked: blocked.slice(0, limit), langCourses: openLang.length };
}
