// 규칙 설정을 바꾸기 전 영향 미리보기 (AD-03) — 순수 함수
import { evaluateAgencyService, evaluateJob, evaluateProgram, type CandidateFacts, type Eligibility, type JobFacts, type ProgramFacts, type AgencyServiceFacts } from "./eligibility";
import type { RulePolicy } from "./rulePolicy";

export type ImpactOpp =
  | { type: "JOB"; id: string; title: string; data: JobFacts }
  | { type: "AGENCY_SERVICE"; id: string; title: string; data: AgencyServiceFacts }
  | { type: "UNIV_PROGRAM"; id: string; title: string; data: ProgramFacts };

export function verdictWith(c: CandidateFacts, o: ImpactOpp, p: RulePolicy): Eligibility {
  if (o.type === "JOB") return evaluateJob(c, o.data, p).status;
  if (o.type === "AGENCY_SERVICE") return evaluateAgencyService(c, o.data, p).status;
  return evaluateProgram(c, o.data, p).status;
}

export type Impact = {
  pairs: number;
  /** 지원 가능 → 지원 불가 (후보자가 추천·지원에서 빠짐) */
  blocked: number;
  /** 지원 불가 → 지원 가능 */
  unblocked: number;
  /** ELIGIBLE ↔ NEEDS_ACTION 사이 변화 */
  softened: number;
  /** 기회별로 가장 많이 바뀐 것 (최대 5개) */
  top: { type: ImpactOpp["type"]; id: string; title: string; blocked: number; unblocked: number }[];
};

/** 후보자 × 공개 기회 모든 쌍을 옛 정책·새 정책으로 판정해 바뀌는 수를 센다 */
export function policyImpact(candidates: CandidateFacts[], opps: ImpactOpp[], before: RulePolicy, after: RulePolicy): Impact {
  let blocked = 0;
  let unblocked = 0;
  let softened = 0;
  const per = new Map<string, Impact["top"][number]>();
  for (const o of opps) {
    for (const c of candidates) {
      const a = verdictWith(c, o, before);
      const b = verdictWith(c, o, after);
      if (a === b) continue;
      const row = per.get(o.id) ?? { type: o.type, id: o.id, title: o.title, blocked: 0, unblocked: 0 };
      if (b === "INELIGIBLE") {
        blocked++;
        row.blocked++;
      } else if (a === "INELIGIBLE") {
        unblocked++;
        row.unblocked++;
      } else softened++;
      per.set(o.id, row);
    }
  }
  const top = [...per.values()].sort((x, y) => y.blocked + y.unblocked - (x.blocked + x.unblocked)).slice(0, 5);
  return { pairs: candidates.length * opps.length, blocked, unblocked, softened, top };
}
