// 저장 검색·새 글 알림 (CA-09) — 순수 함수. 검색 화면(/opportunities)과 알림 작업(scripts/alerts.ts)이 같은 조건을 쓴다.
import { GRAD_VISAS, JOB_CATEGORIES, STUDY_LEVELS, isOneOf } from "./catalog";

export const SEARCH_TABS = ["jobs", "agencies", "programs"] as const;
export type SearchTab = (typeof SEARCH_TABS)[number];
export const MAX_SAVED_SEARCHES = 10;
/** 같은 저장 검색으로 알림은 12시간에 한 번까지 (새 글은 모아서 알린다) */
export const ALERT_GAP_MS = 12 * 3600_000;

export type SearchFilters = { tab: SearchTab; country?: "KR" | "VN"; category?: string; level?: string; q?: string; grad?: boolean };

const str = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 100) : "");

/** 주소 쿼리나 저장된 값에서 쓸 수 있는 조건만 남긴다 */
export function normalizeSearch(raw: Record<string, unknown>): SearchFilters {
  const tab: SearchTab = isOneOf(SEARCH_TABS, raw.tab) ? raw.tab : "jobs";
  const q = str(raw.q);
  const f: SearchFilters = { tab };
  if (q) f.q = q;
  if (tab === "jobs") {
    if (raw.grad === true || raw.visa === "grad" || raw.grad === "1") f.grad = true;
    else if (isOneOf(["KR", "VN"] as const, raw.country)) f.country = raw.country;
    if (isOneOf(JOB_CATEGORIES, raw.category)) f.category = raw.category;
  }
  if (tab === "programs" && isOneOf(STUDY_LEVELS, raw.level)) f.level = raw.level;
  return f;
}

/** 조건이 하나도 없으면 저장할 이유가 없다 (탭 전체 알림은 너무 많다) — 단, 졸업생 필터·검색어·분류 하나면 충분 */
export const isMeaningful = (f: SearchFilters) => !!(f.q || f.country || f.category || f.level || f.grad);

/** 검색 화면 주소 (언어 없는 경로) */
export function searchPath(f: SearchFilters) {
  const p = new URLSearchParams({ tab: f.tab });
  if (f.country) p.set("country", f.country);
  if (f.category) p.set("category", f.category);
  if (f.level) p.set("level", f.level);
  if (f.grad) p.set("visa", "grad");
  if (f.q) p.set("q", f.q);
  return `/opportunities?${p.toString()}`;
}

/** 같은 조건인지 (중복 저장 방지) */
export const sameSearch = (a: SearchFilters, b: SearchFilters) => searchPath(a) === searchPath(b);

const contains = (q: string) => ({ contains: q, mode: "insensitive" as const });

/** Prisma where (공개 조건은 호출한 쪽에서 더한다) */
export function jobWhere(f: { country?: string; category?: string; q?: string; grad?: boolean }) {
  return {
    ...(f.grad ? { workCountry: "KR", visaTypes: { hasSome: [...GRAD_VISAS] } } : f.country ? { workCountry: f.country } : {}),
    ...(f.category ? { category: f.category } : {}),
    ...(f.q ? { OR: [{ title: contains(f.q) }, { region: contains(f.q) }] } : {}),
  };
}

export function serviceWhere(f: Pick<SearchFilters, "q">) {
  return f.q ? { title: contains(f.q) } : {};
}

export function programWhere(f: Pick<SearchFilters, "level" | "q">) {
  return {
    ...(f.level ? { level: f.level } : {}),
    ...(f.q ? { OR: [{ title: contains(f.q) }, { major: contains(f.q) }] } : {}),
  };
}

/** 이 시각 뒤에 처음 공개된 글 (예전 글은 publishedAt이 없을 수 있어 createdAt으로 본다) */
export function publishedAfter(since: Date) {
  return { OR: [{ publishedAt: { gt: since } }, { publishedAt: null, createdAt: { gt: since } }] };
}

/** 이번에 알릴까: 새 글이 있고, 지난 알림 뒤 12시간이 지났을 때 */
export function shouldAlert(newCount: number, lastNotifiedAt: Date | null, now = new Date()) {
  return newCount > 0 && (!lastNotifiedAt || now.getTime() - lastNotifiedAt.getTime() >= ALERT_GAP_MS);
}
