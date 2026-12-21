import "server-only";
import { policy } from "@/lib/rules";
import { db } from "@/lib/db";
import { evaluateProgram, evaluateProxy, type CandidateFacts } from "@/lib/domain/eligibility";

// F5 유학원 대행 지원 공통 조회 (docs/02 SA-05, docs/04 §3-②)

export const CONSENT_VERSION = "2026-12";
export const delegationKind = (agencyOrgId: string) => `AGENCY_DELEGATION:${agencyOrgId}`;

export async function hasDelegation(userId: string, agencyOrgId: string) {
  return !!(await db.consent.findFirst({ where: { userId, kind: delegationKind(agencyOrgId), revokedAt: null }, select: { id: true } }));
}

/** 유학원과 제휴가 ACTIVE인 대학 기관 id */
export async function activePartnerUniversities(agencyOrgId: string) {
  const rows = await db.agencyPartnership.findMany({ where: { agencyOrgId, status: "ACTIVE" }, select: { universityOrgId: true } });
  return new Set(rows.map((r) => r.universityOrgId));
}

export async function isActivePartner(agencyOrgId: string, universityOrgId: string) {
  return !!(await db.agencyPartnership.findFirst({ where: { agencyOrgId, universityOrgId, status: "ACTIVE" }, select: { id: true } }));
}

type ProgramLike = Parameters<typeof evaluateProgram>[1] & { orgId: string; acceptsAgencyApplications: boolean };

/** 학생 × 과정 대행 지원 판정: 과정 규칙 + 대행 허용·제휴·위임 HARD 규칙 */
export function proxyVerdict(facts: CandidateFacts, program: ProgramLike, partners: Set<string>, delegated: boolean) {
  return evaluateProxy(evaluateProgram(facts, program, policy()), {
    acceptsAgencyApplications: program.acceptsAgencyApplications,
    partnershipActive: partners.has(program.orgId),
    delegated,
  });
}

/** 유학원이 대행할 수 있는 상담 건 (상담 수락 이후 단계) */
export const delegableEngagementWhere = (agencyOrgId: string) => ({
  agencyOrgId,
  status: { in: ["ACCEPTED", "CONSULTING", "CONTRACTED", "IN_PROGRESS"] },
});
