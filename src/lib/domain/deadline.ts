// 모집 마감 규칙 (Phase 11) — 순수 함수. 마감은 한국 시간으로 그날 끝까지

const DAY = 86400_000;
const KST = 9 * 3600_000;
export const CLOSING_SOON_DAYS = 3;

/** "2027-01-31" → 한국 시간 그날 23:59:59. 빈 값은 null, 잘못된 값은 undefined */
export function parseDeadline(raw: string): Date | null | undefined {
  const s = raw.trim();
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return undefined;
  const d = new Date(`${s}T23:59:59+09:00`);
  return Number.isNaN(d.getTime()) || deadlineInput(d) !== s ? undefined : d;
}

/** <input type="date"> 값 (한국 날짜) */
export const deadlineInput = (d: Date | null | undefined) => (d ? new Date(d.getTime() + KST).toISOString().slice(0, 10) : "");

/** 한국 날짜로 남은 날. 오늘 마감이면 0, 지났으면 음수 */
export function daysLeft(closesAt: Date, now = new Date()) {
  const day = (t: number) => Math.floor((t + KST) / DAY);
  return day(closesAt.getTime()) - day(now.getTime());
}

export const isPast = (closesAt: Date | null | undefined, now = new Date()) => !!closesAt && closesAt < now;

/** 마감이 가까운 순. 마감일이 없는 글은 뒤로 (서로는 원래 순서) */
export function byDeadline<T extends { closesAt: Date | null }>(rows: T[]) {
  return [...rows].sort((a, b) => (a.closesAt?.getTime() ?? Infinity) - (b.closesAt?.getTime() ?? Infinity) || 0);
}
