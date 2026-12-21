import "server-only";
import { createHash, randomInt } from "node:crypto";
import { db } from "@/lib/db";

// 인력송출 파트너(LABOR_AGENT) 공통 (docs/02 §7 LA-01~03)

export const laborKind = (agentOrgId: string) => `LABOR_DELEGATION:${agentOrgId}`;
export const LABOR_PREFIX = "LABOR_DELEGATION:";

/** 본인 확인 코드 유효 기간·시도 횟수 */
export const CLAIM_DAYS = 7;
export const CLAIM_MAX_ATTEMPTS = 5;

export const newClaimCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
/** 코드는 사용자 id와 함께 해시해 저장한다 (같은 코드라도 사용자마다 다른 값) */
export const hashClaimCode = (userId: string, code: string) => createHash("sha256").update(`${userId}:${code}`).digest("hex");

export async function hasLaborDelegation(userId: string, agentOrgId: string) {
  return !!(await db.consent.findFirst({ where: { userId, kind: laborKind(agentOrgId), revokedAt: null }, select: { id: true } }));
}

/** 후보자가 위임한 송출기관 id 목록 */
export async function laborAgentsOf(userId: string) {
  const rows = await db.consent.findMany({ where: { userId, kind: { startsWith: LABOR_PREFIX }, revokedAt: null }, select: { kind: true } });
  return rows.map((r) => r.kind.slice(LABOR_PREFIX.length));
}

/** 한국 근무 공고 지원인지 (송출 절차 대상) */
export async function isKrJobApplication(app: { oppType: string; oppId: string }) {
  if (app.oppType !== "JOB") return false;
  const job = await db.jobPosting.findUnique({ where: { id: app.oppId }, select: { workCountry: true } });
  return job?.workCountry === "KR";
}
