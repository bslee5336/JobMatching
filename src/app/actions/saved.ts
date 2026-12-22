"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { getOpportunity } from "@/lib/opportunities";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { isLocale } from "@/lib/i18n/config";
import { isOneOf, OPP_TYPES } from "@/lib/domain/catalog";
import { MAX_SAVED_SEARCHES, isMeaningful, normalizeSearch, sameSearch, type SearchFilters } from "@/lib/domain/savedSearch";

export type SaveSearchState = { error?: "login" | "empty" | "limit" | "duplicate"; ok?: boolean } | undefined;

async function candidate() {
  const me = await getCurrentUser();
  return me?.role === "CANDIDATE" ? me : null;
}

/** 이름을 비우면 조건으로 만든다: "Việc làm · Hàn Quốc · Hàn · cnc" */
async function autoLabel(f: SearchFilters, locale: string) {
  const d = await getDictionary(isLocale(locale) ? locale : "vi");
  const parts = [d.opp.tabs[f.tab]];
  if (f.grad) parts.push(d.grad.filter);
  if (f.country) parts.push(d.opp.workIn[f.country]);
  if (f.category) parts.push((d.enums.jobCategory as Record<string, string>)[f.category] ?? f.category);
  if (f.level) parts.push((d.enums.studyLevel as Record<string, string>)[f.level] ?? f.level);
  if (f.q) parts.push(`“${f.q}”`);
  return parts.join(" · ").slice(0, 120);
}

/** 지금 검색 조건 저장 (CA-09): 새 글이 맞으면 알림 */
export async function saveSearch(_prev: SaveSearchState, fd: FormData): Promise<SaveSearchState> {
  const me = await candidate();
  if (!me) return { error: "login" };
  const f = normalizeSearch(Object.fromEntries(fd));
  if (!isMeaningful(f)) return { error: "empty" };
  const mine = await db.savedSearch.findMany({ where: { userId: me.id } });
  if (mine.some((s) => sameSearch(normalizeSearch({ ...(s.params as object), tab: s.tab }), f))) return { error: "duplicate" };
  if (mine.length >= MAX_SAVED_SEARCHES) return { error: "limit" };
  const label = String(fd.get("label") ?? "").trim().slice(0, 120) || (await autoLabel(f, me.locale));
  const { tab, ...params } = f;
  await db.savedSearch.create({ data: { userId: me.id, tab, params, label } });
  refresh();
  return { ok: true };
}

export async function toggleSearchAlert(fd: FormData) {
  const me = await candidate();
  if (!me) return;
  const id = String(fd.get("id") ?? "");
  const s = await db.savedSearch.findFirst({ where: { id, userId: me.id } });
  if (!s) return;
  // 다시 켜면 지금부터 새로 올라오는 글만 알린다
  await db.savedSearch.update({ where: { id }, data: s.alert ? { alert: false } : { alert: true, lastCheckedAt: new Date() } });
  refresh();
}

export async function deleteSavedSearch(fd: FormData) {
  const me = await candidate();
  if (!me) return;
  await db.savedSearch.deleteMany({ where: { id: String(fd.get("id") ?? ""), userId: me.id } });
  refresh();
}

/** 관심 저장(찜) 켜기·끄기. 공개 중인 글만 새로 저장할 수 있다 */
export async function toggleBookmark(fd: FormData) {
  const me = await candidate();
  if (!me) return;
  const oppType = String(fd.get("oppType") ?? "");
  const oppId = String(fd.get("oppId") ?? "");
  if (!isOneOf(OPP_TYPES, oppType) || !oppId) return;
  const key = { userId_oppType_oppId: { userId: me.id, oppType, oppId } };
  const existing = await db.bookmark.findUnique({ where: key });
  if (existing) await db.bookmark.delete({ where: key });
  else {
    if (!(await getOpportunity(oppType, oppId, true))) return;
    if ((await db.bookmark.count({ where: { userId: me.id } })) >= 200) return;
    await db.bookmark.create({ data: { userId: me.id, oppType, oppId } });
  }
  refresh();
}
