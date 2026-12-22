import "server-only";
import { db } from "@/lib/db";
import { isMinor, needsGuardianFor } from "@/lib/domain/trust";

// CA-10 보호자 동의: 만 18세 미만 학생은 보호자가 승인해야 대학 지원·유학원 상담을 낼 수 있다

export async function hasGuardianConsent(candidateId: string) {
  return !!(await db.guardianConsent.findFirst({ where: { candidateId, status: "APPROVED" }, select: { id: true } }));
}

/** 이 신청을 막아야 하는가 (미성년 + 보호자 승인 없음) */
export async function guardianBlocks(profile: { id: string; birthDate: Date | null }, oppType: string) {
  if (!needsGuardianFor(oppType) || !isMinor(profile.birthDate)) return false;
  return !(await hasGuardianConsent(profile.id));
}
