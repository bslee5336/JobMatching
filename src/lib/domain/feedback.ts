export const FEEDBACK_KINDS = ["BUG", "HARD", "IDEA", "OTHER"] as const;
export const FEEDBACK_STATUSES = ["NEW", "DOING", "DONE"] as const;

/** 보던 화면 주소에서 언어·기록 번호 이외의 것(검색어, 링크의 비밀값)을 남기지 않는다 */
export function safePath(raw: string): string | null {
  const p = raw.split(/[?#]/)[0];
  return /^\/(ko|vi|en)(\/[a-zA-Z0-9_-]+)*\/?$/.test(p) && p.length <= 200 ? p : null;
}
