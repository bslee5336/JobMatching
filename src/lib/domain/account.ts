// 계정 관리 규칙 (Phase 8) — 순수 함수

/** 메일로 보낸 재설정 링크 / 운영자가 만든 링크 / 운영자 확인을 기다리는 요청의 유효 시간 */
export const RESET_LINK_MS = 60 * 60_000;
export const RESET_ADMIN_LINK_MS = 24 * 3600_000;
export const RESET_QUEUE_MS = 7 * 86400_000;

export type OrgLeaveFacts = { role: string; otherMembers: number; activeApplications: number; activeEngagements: number; unpaid: number; activeDeployments: number };

/** 기관 구성원이 탈퇴하지 못하는 이유 (없으면 null). 대표가 아니면 언제든 탈퇴할 수 있다 */
export function leaveBlock(f: OrgLeaveFacts): "orgMembers" | "orgActive" | "orgUnpaid" | null {
  if (f.role !== "OWNER") return null;
  if (f.otherMembers > 0) return "orgMembers";
  if (f.activeApplications + f.activeEngagements + f.activeDeployments > 0) return "orgActive";
  if (f.unpaid > 0) return "orgUnpaid";
  return null;
}

/** 탈퇴한 계정의 이메일 자리 (다시 가입할 수 있게 원래 주소는 비운다) */
export const deletedEmail = (userId: string) => `deleted-${userId}@deleted.invalid`;

/** 기기 목록에 보일 짧은 이름: "Chrome · Windows" */
export function deviceName(ua: string | null | undefined) {
  if (!ua) return null;
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : null;
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : null;
  return [browser, os].filter(Boolean).join(" · ") || null;
}
