// 첫 이용 안내: 무엇부터 할지 — 순수 함수. path는 언어 없는 경로

export type GuideStep = { key: "cv" | "score" | "consent" | "matches" | "apply" | "docs" | "verified" | "profile" | "posting" | "publish" | "team"; path: string; done: boolean };

export function candidateGuide(f: { completeness: number; hasScore: boolean; aiConsent: boolean; hasMatches: boolean; applied: boolean }): GuideStep[] {
  return [
    { key: "cv", path: "/profile", done: f.completeness >= 60 },
    { key: "score", path: "/profile", done: f.hasScore },
    { key: "consent", path: "/profile", done: f.aiConsent },
    { key: "matches", path: "/matches", done: f.hasMatches },
    { key: "apply", path: "/opportunities", done: f.applied },
  ];
}

/** 송출기관은 공고를 올리지 않으므로 서류·인증·구성원까지만 */
export function orgGuide(f: { type: string; missingDocs: boolean; verified: boolean; hasProfile: boolean; postings: number; published: number; members: number }): GuideStep[] {
  const posts = f.type !== "LABOR_AGENT";
  return [
    { key: "docs", path: "/org/verify", done: !f.missingDocs || f.verified },
    { key: "verified", path: "/org/verify", done: f.verified },
    { key: "profile", path: "/org/profile", done: f.hasProfile },
    ...(posts ? [{ key: "posting" as const, path: "/org/opportunities/new", done: f.postings > 0 }, { key: "publish" as const, path: "/org/opportunities", done: f.published > 0 }] : []),
    { key: "team", path: "/org/team", done: f.members > 1 },
  ];
}

/** 처음 안 한 일이 '지금 할 일'. 모두 했거나 닫았으면 안내를 보이지 않는다 */
export const nextStep = (steps: GuideStep[]) => steps.find((s) => !s.done) ?? null;
