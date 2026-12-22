// 기관 공개 프로필 규칙 — 순수 함수
import { ruleScreen } from "@/lib/domain/moderation";

export const LOGO_MAX_BYTES = 1024 * 1024;

/** 웹사이트: http(s)만. "www.example.com"처럼 적으면 https를 붙인다. 빈 값은 null, 잘못된 값은 undefined */
export function normalizeWebsite(raw: string): string | null | undefined {
  const s = raw.trim();
  if (!s) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`);
    if ((u.protocol !== "https:" && u.protocol !== "http:") || !u.hostname.includes(".") || u.username || u.password) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

/** 공개 소개 글에 쓸 수 없는 내용: (기업·송출기관) 구직자에게 돈 요구, 차별 조건, 개인 연락처·메신저로 유도 */
export function profileProblem(orgType: string, description: string): "fee" | "discrimination" | "contact" | null {
  const flags = ruleScreen({ type: orgType === "UNIVERSITY" ? "UNIV_PROGRAM" : orgType === "STUDY_AGENCY" ? "AGENCY_SERVICE" : "JOB", title: "", description });
  if (flags.some((f) => f.kind === "BROKER_FEE")) return "fee";
  if (flags.some((f) => f.kind === "DISCRIMINATION")) return "discrimination";
  if (flags.some((f) => f.kind === "CONTACT_OFFPLATFORM")) return "contact";
  return null;
}
