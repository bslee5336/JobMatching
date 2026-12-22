// Phase 7 순수 함수: 보호자 동의(CA-10), 유학원 실적·후기(SA-08), 팀 초대(SA-07)
import { ageOf } from "@/lib/format";

// ───────── 보호자 동의 ─────────

/** 베트남·한국 모두 만 18세부터 성인 */
export const AGE_OF_MAJORITY = 18;
export const GUARDIAN_DAYS = 7;
export const GUARDIAN_RELATIONS = ["PARENT", "LEGAL_GUARDIAN", "OTHER"] as const;

/** 생년월일이 있고 만 18세 미만이면 미성년. 생년월일이 없으면 판단하지 않는다 */
export const isMinor = (birthDate: Date | null | undefined, now = new Date()) => {
  const age = ageOf(birthDate, now);
  return age !== null && age < AGE_OF_MAJORITY;
};

/** 보호자 동의가 필요한 신청: 대학 지원(어학·학위)과 유학원 상담 */
export const needsGuardianFor = (oppType: string) => oppType === "UNIV_PROGRAM" || oppType === "AGENCY_SERVICE";

/** 동의 요청 상태 전이: 보호자는 PENDING에서 승인·거절, 학생·보호자는 승인 후 철회할 수 있다 */
export function guardianDecisionOk(status: string, decision: "APPROVED" | "DECLINED" | "REVOKED") {
  if (decision === "REVOKED") return status === "APPROVED" || status === "PENDING";
  return status === "PENDING";
}

// ───────── 유학원 실적 ─────────

export const ADMITTED = ["OFFERED", "ACCEPTED", "VISA_PROCESSING", "COMPLETED"];

export type AgencyRecord = {
  students: number; // 상담을 수락한 학생 수
  completedConsults: number; // 상담 완료(출국)
  proxyApplications: number; // 학생 확인을 거쳐 대학에 제출한 대행 지원
  admitted: number; // 그중 합격·입학허가 이상
  enrolled: number; // 등록 완료(비자 발급 후 입학)
  visaDenied: number;
};

/** engagements: 이 유학원의 상담 상태들, proxyApps: 이 유학원이 대행한(학생 확인 후) 지원 상태들 */
export function agencyRecord(engagements: string[], proxyApps: string[]): AgencyRecord {
  return {
    students: engagements.filter((s) => !["REQUESTED", "DECLINED"].includes(s)).length,
    completedConsults: engagements.filter((s) => s === "COMPLETED").length,
    proxyApplications: proxyApps.filter((s) => s !== "PENDING_STUDENT").length,
    admitted: proxyApps.filter((s) => ADMITTED.includes(s)).length,
    enrolled: proxyApps.filter((s) => s === "COMPLETED").length,
    visaDenied: proxyApps.filter((s) => s === "VISA_DENIED").length,
  };
}

/** 비율(%) — 분모가 작으면 오해를 부르므로 5건 미만이면 보여 주지 않는다 */
export const rate = (n: number, of: number) => (of >= 5 ? Math.round((n / of) * 100) : null);

// ───────── 후기 ─────────

/** 후기를 남길 수 있는 상담 단계 */
export const REVIEWABLE_ENG = ["COMPLETED"];
export const canReview = (engStatus: string) => REVIEWABLE_ENG.includes(engStatus);

export function ratingSummary(ratings: number[]) {
  if (ratings.length === 0) return { avg: null as number | null, count: 0, dist: [0, 0, 0, 0, 0] };
  const dist = [0, 0, 0, 0, 0];
  for (const r of ratings) dist[Math.min(5, Math.max(1, r)) - 1]++;
  const avg = Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10;
  return { avg, count: ratings.length, dist };
}

/** 공개 화면용 이름 가리기: "Trần Văn An" → "Trần V. A." */
export function maskName(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "—";
  if (words.length === 1) return `${[...words[0]][0]}***`;
  return [words[0], ...words.slice(1).map((w) => `${[...w][0]}.`)].join(" ");
}

// ───────── 팀 초대 ─────────

export const INVITE_DAYS = 7;
/** 기관 한 곳의 구성원 수 상한 (대기 중 초대 포함) */
export const MAX_MEMBERS = 30;

/** 구성원 내보내기: 대표만, 자기 자신·다른 대표는 안 된다 */
export function canRemoveMember(actor: { role: string; userId: string }, target: { role: string; userId: string }) {
  return actor.role === "OWNER" && target.role !== "OWNER" && actor.userId !== target.userId;
}
