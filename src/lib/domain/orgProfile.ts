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

/** 심사 전(PENDING·REJECTED)에는 이름을 바로 고칠 수 있다. 인증된 뒤(정지 포함)에는 운영자가 승인해야 바뀐다 */
export const nameNeedsApproval = (verifyStatus: string) => verifyStatus !== "PENDING" && verifyStatus !== "REJECTED";

/** 운영자가 심사 화면에서 본 이름. 승인할 때 지금 이름과 같은지 비교한다 */
export const seenNames = (o: { nameVi: string | null; nameEn: string | null }) => JSON.stringify([o.nameVi, o.nameEn]);

/** 공개되는 글(이름·지역·소개)에 쓸 수 없는 내용: (기업·송출기관) 구직자에게 돈 요구, 차별 조건, 개인 연락처·메신저로 유도 */
export function profileProblem(orgType: string, ...texts: string[]): "fee" | "discrimination" | "contact" | null {
  const flags = ruleScreen({ type: orgType === "UNIVERSITY" ? "UNIV_PROGRAM" : orgType === "STUDY_AGENCY" ? "AGENCY_SERVICE" : "JOB", title: "", description: texts.join("\n") });
  if (flags.some((f) => f.kind === "BROKER_FEE")) return "fee";
  if (flags.some((f) => f.kind === "DISCRIMINATION")) return "discrimination";
  if (flags.some((f) => f.kind === "CONTACT_OFFPLATFORM")) return "contact";
  return null;
}
