// 지원(Application)과 유학원 상담(AgencyEngagement) 상태 전이 규칙 — 순수 함수.
// 설계: docs/02-functional-spec.md §9, §10

/** CANDIDATE: 후보자 본인, ORG: 기회를 소유한 기관, AGENCY: 대행 지원한 유학원 (F5) */
export type Actor = "CANDIDATE" | "ORG" | "AGENCY";

export const APPLICATION_STATUSES = [
  "PENDING_STUDENT", // F5: 유학원이 대행 작성, 학생 확인 전 (대학에는 보이지 않음)
  "SUBMITTED",
  "SCREENING",
  "INTERVIEW",
  "OFFERED",
  "ACCEPTED",
  "VISA_PROCESSING",
  "COMPLETED",
  "REJECTED",
  "WITHDRAWN",
  "VISA_DENIED",
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** 진행 중(취소·거절 가능) 단계 */
const OPEN_STAGES: ApplicationStatus[] = ["SUBMITTED", "SCREENING", "INTERVIEW", "OFFERED"];

/**
 * @param needsVisa 한국 입국이 필요한 지원인지 (한국 근무 공고, 한국 대학 프로그램).
 *                  베트남 현지 채용은 ACCEPTED → COMPLETED.
 */
export function nextApplicationStatuses(status: string, actor: Actor, needsVisa: boolean): ApplicationStatus[] {
  const s = status as ApplicationStatus;
  if (s === "PENDING_STUDENT") {
    // 학생 확인 없이는 SUBMITTED로 갈 수 없다 (docs/02 §9)
    if (actor === "CANDIDATE") return ["SUBMITTED", "WITHDRAWN"];
    if (actor === "AGENCY") return ["WITHDRAWN"];
    return [];
  }
  if (actor === "AGENCY") return [];
  if (actor === "CANDIDATE") {
    if (s === "OFFERED") return ["ACCEPTED", "WITHDRAWN"];
    if (OPEN_STAGES.includes(s)) return ["WITHDRAWN"];
    return [];
  }
  switch (s) {
    case "SUBMITTED":
      return ["SCREENING", "INTERVIEW", "OFFERED", "REJECTED"];
    case "SCREENING":
      return ["INTERVIEW", "OFFERED", "REJECTED"];
    case "INTERVIEW":
      return ["OFFERED", "REJECTED"];
    case "OFFERED":
      return ["REJECTED"];
    case "ACCEPTED":
      return needsVisa ? ["VISA_PROCESSING"] : ["COMPLETED"];
    case "VISA_PROCESSING":
      return ["COMPLETED", "VISA_DENIED"];
    default:
      return [];
  }
}

export function canTransitionApplication(from: string, to: string, actor: Actor, needsVisa: boolean) {
  return nextApplicationStatuses(from, actor, needsVisa).includes(to as ApplicationStatus);
}

export const APPLICATION_PIPELINE = (needsVisa: boolean): ApplicationStatus[] =>
  needsVisa
    ? ["SUBMITTED", "SCREENING", "INTERVIEW", "OFFERED", "ACCEPTED", "VISA_PROCESSING", "COMPLETED"]
    : ["SUBMITTED", "SCREENING", "INTERVIEW", "OFFERED", "ACCEPTED", "COMPLETED"];

/** 대학이 보는 지원인지 (학생 확인 전 대행 초안은 숨긴다) */
export const visibleToOrg = (s: string) => s !== "PENDING_STUDENT";

export const isTerminal = (s: string) => ["COMPLETED", "REJECTED", "WITHDRAWN", "VISA_DENIED"].includes(s);

// ───────── 유학원 상담 ─────────

export const ENGAGEMENT_STATUSES = [
  "REQUESTED",
  "ACCEPTED",
  "CONSULTING",
  "CONTRACTED",
  "IN_PROGRESS",
  "COMPLETED",
  "DECLINED",
  "CANCELLED",
] as const;
export type EngagementStatus = (typeof ENGAGEMENT_STATUSES)[number];

export function nextEngagementStatuses(status: string, actor: Actor): EngagementStatus[] {
  const s = status as EngagementStatus;
  if (actor === "CANDIDATE") {
    return ["REQUESTED", "ACCEPTED", "CONSULTING", "CONTRACTED"].includes(s) ? ["CANCELLED"] : [];
  }
  switch (s) {
    case "REQUESTED":
      return ["ACCEPTED", "DECLINED"];
    case "ACCEPTED":
      return ["CONSULTING"];
    case "CONSULTING":
      return ["CONTRACTED"];
    case "CONTRACTED":
      return ["IN_PROGRESS"];
    case "IN_PROGRESS":
      return ["COMPLETED"];
    default:
      return [];
  }
}

export function canTransitionEngagement(from: string, to: string, actor: Actor) {
  return nextEngagementStatuses(from, actor).includes(to as EngagementStatus);
}

export const ENGAGEMENT_PIPELINE: EngagementStatus[] = ["REQUESTED", "ACCEPTED", "CONSULTING", "CONTRACTED", "IN_PROGRESS", "COMPLETED"];

// ───────── 조건부 입학 제안 (UN-05) ─────────

export type OfferConditions = { minTopik?: number | null; minIelts?: number | null };

/** 제안 조건을 지금 후보자 성적이 충족하는지. 조건이 없으면 true. TOPIK·IELTS가 둘 다 있으면 하나만 충족해도 된다. */
export function offerConditionMet(o: OfferConditions, c: { topikLevel?: number | null; ieltsScore?: number | null }) {
  const needTopik = (o.minTopik ?? 0) > 0;
  const needIelts = (o.minIelts ?? 0) > 0;
  if (!needTopik && !needIelts) return true;
  const topik = needTopik && (c.topikLevel ?? 0) >= (o.minTopik as number);
  const ielts = needIelts && (c.ieltsScore ?? 0) >= (o.minIelts as number);
  return topik || ielts;
}

/** 대학이 조건부 제안을 낼 수 있는 지원 단계 */
export const OFFERABLE_STAGES = ["SUBMITTED", "SCREENING", "INTERVIEW"];

/**
 * 조건부 제안 상태 전이.
 * 학생: OPEN → ACCEPTED | DECLINED. 대학: OPEN|ACCEPTED → WITHDRAWN, ACCEPTED → MET(조건 충족 확인).
 */
export function nextOfferStatuses(status: string, actor: "CANDIDATE" | "ORG"): string[] {
  if (actor === "CANDIDATE") return status === "OPEN" ? ["ACCEPTED", "DECLINED"] : [];
  if (status === "OPEN") return ["WITHDRAWN"];
  if (status === "ACCEPTED") return ["MET", "WITHDRAWN"];
  return [];
}

// ───────── 유학원–대학 제휴 (SA-06, UN-04) ─────────

export type PartnerSide = "AGENCY" | "UNIVERSITY";

/** 유학원이 요청하고 대학이 승인한다. 어느 쪽이든 활성 제휴를 끝낼 수 있다. */
export function nextPartnershipStatuses(status: string, side: PartnerSide): string[] {
  if (side === "AGENCY") {
    if (status === "REQUESTED" || status === "ACTIVE") return ["ENDED"];
    if (status === "DECLINED" || status === "ENDED") return ["REQUESTED"];
    return [];
  }
  if (status === "REQUESTED") return ["ACTIVE", "DECLINED"];
  if (status === "ACTIVE") return ["ENDED"];
  return [];
}

// ───────── 메시지 (C-06) ─────────

/** 기관이 지원을 검토 단계로 올린 뒤(상호 관심)에만 1:1 메시지를 연다 */
const MESSAGE_APP = ["SCREENING", "INTERVIEW", "OFFERED", "ACCEPTED", "VISA_PROCESSING", "COMPLETED"];
const MESSAGE_ENG = ["ACCEPTED", "CONSULTING", "CONTRACTED", "IN_PROGRESS", "COMPLETED"];
export const canMessage = (kind: "app" | "eng", status: string) => (kind === "app" ? MESSAGE_APP : MESSAGE_ENG).includes(status);

/** 연락처를 보여 주는 단계 (지원: 면접부터, 상담: 수락부터) */
export const CONTACT_APP = ["INTERVIEW", "OFFERED", "ACCEPTED", "VISA_PROCESSING", "COMPLETED"];
export const CONTACT_ENG = ["ACCEPTED", "CONSULTING", "CONTRACTED", "IN_PROGRESS", "COMPLETED"];

/** 유학원이 대행 지원·위임을 받을 수 있는 상담 단계 */
export const DELEGABLE_ENG = ["ACCEPTED", "CONSULTING", "CONTRACTED", "IN_PROGRESS"];

// ───────── Phase 4: 송출 절차 (LA-03) ─────────

/** 한국 취업 확정 후 베트남 측 송출 단계 (Law 69/2020/QH14: 인가 송출기관이 담당) */
export const DEPLOYMENT_STEPS = ["CONTRACT", "TRAINING", "HEALTH_CHECK", "VISA_DOCS", "VISA_ISSUED", "FLIGHT", "DEPARTED"] as const;
export type DeploymentStep = (typeof DEPLOYMENT_STEPS)[number];

/** 송출 절차를 시작할 수 있는 지원: 한국 근무 공고에 채용 확정 이후 */
export const DEPLOYABLE_APP = ["ACCEPTED", "VISA_PROCESSING", "COMPLETED"];

/** 단계 완료 표시를 바꾼 결과. 출국(DEPARTED)이 끝나면 상태도 DEPARTED */
export function toggleDeploymentStep(steps: Record<string, string>, step: string, done: boolean, at = new Date()) {
  if (!(DEPLOYMENT_STEPS as readonly string[]).includes(step)) return null;
  const next = { ...steps };
  if (done) next[step] = next[step] ?? at.toISOString();
  else delete next[step];
  return { steps: next, status: next.DEPARTED ? "DEPARTED" : "IN_PROGRESS" };
}

export const deploymentProgress = (steps: Record<string, string>) => DEPLOYMENT_STEPS.filter((s) => steps[s]).length;

// ───────── Phase 4: Pathway (UN-06) ─────────

/** 어학 단계 지원이 이 상태면 학위 단계로 이어서 지원할 수 있다 (어학당 등록 완료) */
export const PATHWAY_LANG_DONE = "COMPLETED";

/** 학위 단계 진학 가능 여부: 어학 단계 등록 완료 + 진학 TOPIK 충족 */
export function pathwayNextStep(p: { minTopik: number | null }, langStatus: string, topikLevel: number | null | undefined) {
  if (langStatus !== PATHWAY_LANG_DONE) return { ready: false as const, reason: "LANG_NOT_DONE" as const };
  if ((p.minTopik ?? 0) > 0 && (topikLevel ?? 0) < (p.minTopik as number)) return { ready: false as const, reason: "TOPIK" as const };
  return { ready: true as const };
}
