// 후보자 프로필 완성도 (0~100). 항목별 가중치 합 = 100.

export type ProfileSnapshot = {
  birthDate?: Date | null;
  residence?: string | null;
  phone?: string | null;
  summary?: string | null;
  goals: string[];
  highestEdu?: string | null;
  experienceMonths?: number | null;
  hasJobPreference: boolean;
  hasStudyPreference: boolean;
  languageScoreCount: number;
};

export type CompletenessItem = "basic" | "contact" | "summary" | "goals" | "education" | "preference" | "language";

export function profileCompleteness(p: ProfileSnapshot): { score: number; missing: CompletenessItem[] } {
  const wantsJob = p.goals.some((g) => g.startsWith("JOB"));
  const wantsStudy = p.goals.some((g) => g.startsWith("STUDY"));
  const preferenceOk =
    p.goals.length > 0 && (!wantsJob || p.hasJobPreference) && (!wantsStudy || p.hasStudyPreference);

  const items: [CompletenessItem, number, boolean][] = [
    ["basic", 15, !!p.birthDate && !!p.residence],
    ["contact", 5, !!p.phone],
    ["summary", 10, !!p.summary && p.summary.trim().length >= 20],
    ["goals", 10, p.goals.length > 0],
    ["education", 20, !!p.highestEdu && p.experienceMonths !== null && p.experienceMonths !== undefined],
    ["preference", 20, preferenceOk],
    ["language", 20, p.languageScoreCount > 0],
  ];

  let score = 0;
  const missing: CompletenessItem[] = [];
  for (const [key, weight, ok] of items) {
    if (ok) score += weight;
    else missing.push(key);
  }
  return { score, missing };
}
