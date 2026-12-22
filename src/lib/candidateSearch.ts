import "server-only";
import { db } from "@/lib/db";
import { readAll } from "@/lib/pages";
import { isMinor } from "@/lib/domain/trust";
import { matchesFilters, type CandidateFilters } from "@/lib/domain/hiring";

// 후보자 검색 (CO-03). 이름·연락처·생년월일·거주지·자기소개는 읽지도 내보내지도 않는다 (생년월일은 미성년 제외에만 쓴다).

export const PAGE_SIZE = 20;

const blind = {
  id: true,
  goals: true,
  skills: true,
  highestEdu: true,
  experienceMonths: true,
  eduVerifiedAt: true,
  expVerifiedAt: true,
  birthDate: true,
  jobPreference: { select: { workCountries: true, jobCategories: true, availableFrom: true } },
  studyPreference: { select: { levels: true, majors: true, intake: true } },
  languageScores: { select: { test: true, level: true, score: true, verified: true } },
} as const;

export async function searchCandidates(side: "JOB" | "STUDY", f: CandidateFilters, page: number) {
  // 이름이 아니라 조건으로만 거르므로 끝까지 읽어 세고, 화면에 보일 쪽만 돌려준다
  const pool = (
    await readAll(
      (q) =>
        db.candidateProfile.findMany({
          ...q,
          where: { searchable: true, user: { status: "ACTIVE" }, goals: { hasSome: side === "JOB" ? ["JOB_KR", "JOB_VN"] : ["STUDY_LANG", "STUDY_DEGREE"] } },
          select: { ...blind, updatedAt: true },
        }),
      2000,
    )
  ).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  const hits = pool.filter((c) => !isMinor(c.birthDate) && matchesFilters(c, side, f));
  const pages = Math.max(1, Math.ceil(hits.length / PAGE_SIZE));
  const p = Math.min(Math.max(1, page), pages);
  return { total: hits.length, page: p, pages, rows: hits.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE) };
}

export type BlindCandidate = Awaited<ReturnType<typeof searchCandidates>>["rows"][number];
