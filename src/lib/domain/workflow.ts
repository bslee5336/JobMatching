// 지원(Application)과 유학원 상담(AgencyEngagement) 상태 전이 규칙 — 순수 함수.
// 설계: docs/02-functional-spec.md §9, §10

export type Actor = "CANDIDATE" | "ORG";

export const APPLICATION_STATUSES = [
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
