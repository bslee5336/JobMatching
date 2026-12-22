import "server-only";
import { policy } from "@/lib/rules";
import { db } from "@/lib/db";
import { isKrGraduate, type CandidateFacts } from "@/lib/domain/eligibility";
import { profileCompleteness } from "@/lib/domain/completeness";

export const profileInclude = { jobPreference: true, studyPreference: true, languageScores: { orderBy: { takenAt: "desc" } } } as const;

export async function getCandidateProfile(userId: string) {
  return db.candidateProfile.findUnique({ where: { userId }, include: profileInclude });
}

export type CandidateProfileFull = NonNullable<Awaited<ReturnType<typeof getCandidateProfile>>>;

/** 규칙 엔진 입력. 언어 점수는 시험별 최고 기록을 쓴다. */
export function toCandidateFacts(p: Omit<CandidateProfileFull, "cvText">, locale: string): CandidateFacts {
  const topik = p.languageScores.filter((s) => s.test.startsWith("TOPIK")).map((s) => s.level ?? 0);
  const ielts = p.languageScores.filter((s) => s.test === "IELTS").map((s) => s.score ?? 0);
  return {
    locale,
    residence: p.residence,
    highestEdu: p.highestEdu,
    experienceMonths: p.experienceMonths,
    topikLevel: topik.length ? Math.max(...topik) : null,
    ieltsScore: ielts.length ? Math.max(...ielts) : null,
    gpa: p.studyPreference?.gpa ?? null,
    provableFundsUsd: p.studyPreference?.provableFundsUsd ?? null,
    workCountries: p.jobPreference?.workCountries ?? [],
    studyLevels: p.studyPreference?.levels ?? [],
    currentVisa: p.jobPreference?.currentVisa ?? null,
    krGraduate: isKrGraduate(p.krGradLevel, p.krGradDate, new Date(), policy().krGradWindowMonths),
  };
}

export function completenessOf(p: CandidateProfileFull, phone?: string | null) {
  return profileCompleteness({
    birthDate: p.birthDate,
    residence: p.residence,
    phone: phone ?? p.phone,
    summary: p.summary,
    goals: p.goals,
    highestEdu: p.highestEdu,
    experienceMonths: p.experienceMonths,
    hasJobPreference: !!p.jobPreference && p.jobPreference.workCountries.length > 0,
    hasStudyPreference: !!p.studyPreference && p.studyPreference.levels.length > 0,
    languageScoreCount: p.languageScores.length,
  });
}

/** 프로필 저장 후 완성도를 다시 계산해 저장한다 */
export async function refreshCompleteness(candidateId: string) {
  const p = await db.candidateProfile.findUniqueOrThrow({ where: { id: candidateId }, include: profileInclude });
  const { score } = completenessOf(p);
  await db.candidateProfile.update({ where: { id: candidateId }, data: { completeness: score } });
  return score;
}
