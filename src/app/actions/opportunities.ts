"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { db } from "@/lib/db";
import { currentOrgMember } from "@/lib/auth/org";
import { isLocale } from "@/lib/i18n/config";
import { ORG_OPP_TYPE } from "@/lib/domain/catalog";
import { aiConfigured } from "@/lib/ai/claude";
import { policy } from "@/lib/rules";
import { rescreenAfterEdit } from "@/lib/moderation";
import { parseOpportunity } from "@/lib/domain/oppInput";
import { changeOppStatus, storeOpportunity } from "@/lib/oppStore";
import { afterOppChange } from "@/lib/matching/live";
import { translateAll, type Lang } from "@/lib/ai/translate";
import { draftPosting, type PostingValues, type PostingWarning } from "@/lib/ai/posting";
import { aiToolsAllowed } from "@/lib/billing";

export type OppFormState = { error?: string } | undefined;

/**
 * 설명 번역(C-04): AI 도우미가 만든 3개 언어 번역을 그대로 쓰되, 사용자가 원문을 고쳤으면 버리고
 * 저장 후 백그라운드에서 다시 번역한다 (키가 없으면 번역 없이 원문만).
 */
function translationsFrom(formData: FormData, description: string, descLang: string) {
  const tr: Record<string, string> = {};
  for (const l of ["ko", "vi", "en"]) {
    const v = String(formData.get(`tr_${l}`) ?? "").trim();
    if (v) tr[l] = v.slice(0, 6000);
  }
  return tr[descLang] === description && Object.keys(tr).length === 3 ? tr : {};
}

function scheduleTranslation(kind: string, id: string, description: string, descLang: string, current: Record<string, string>) {
  if (!aiConfigured() || !description || Object.keys(current).length === 3) return;
  after(async () => {
    const tr = await translateAll(description, descLang as Lang, `${kind}:${id}`);
    if (!tr) return;
    const where = { id, description };
    if (kind === "JOB") await db.jobPosting.updateMany({ where, data: { translations: tr } });
    else if (kind === "AGENCY_SERVICE") await db.agencyService.updateMany({ where, data: { translations: tr } });
    else await db.universityProgram.updateMany({ where, data: { translations: tr } });
  });
}

export type DraftState = { error?: string; values?: PostingValues; warnings?: PostingWarning[]; v?: number } | undefined;

/** AI-07 공고 작성 도우미: 자유 텍스트 → 폼 값 + 3개 언어 설명 + 경고. 저장은 하지 않는다. */
export async function draftPostingAction(_prev: DraftState, formData: FormData): Promise<DraftState> {
  const me = await currentOrgMember();
  if (!me || me.org.verifyStatus !== "VERIFIED") return { error: "forbidden" };
  if (!aiConfigured()) return { error: "unavailable" };
  if (!aiToolsAllowed(me.org)) return { error: "planRequired" };
  const kind = ORG_OPP_TYPE[me.org.type as keyof typeof ORG_OPP_TYPE];
  if (!kind) return { error: "unsupported" };
  const notes = String(formData.get("notes") ?? "").trim();
  if (notes.length < 20) return { error: "tooShort" };
  const out = await draftPosting(kind, notes, me.org.id);
  if ("error" in out) return { error: out.error };
  return { values: out.values, warnings: out.warnings, v: Date.now() };
}

/** 새 기회 등록 또는 수정. 기회 유형은 기관 유형으로 서버에서 결정한다. */
export async function saveOpportunity(_prev: OppFormState, formData: FormData): Promise<OppFormState> {
  const me = await currentOrgMember();
  if (!me) return { error: "forbidden" };
  const lang = String(formData.get("lang") ?? "");
  if (!isLocale(lang)) return { error: "invalid" };
  const id = String(formData.get("id") ?? "") || null;
  const orgId = me.org.id;
  const kind = ORG_OPP_TYPE[me.org.type as keyof typeof ORG_OPP_TYPE];
  if (!kind) return { error: "unsupported" };
  const parsed = parseOpportunity(kind, formData, policy().forbiddenVisas);
  if ("error" in parsed) return { error: parsed.error };
  const translations = translationsFrom(formData, parsed.data.description, parsed.data.descLang);
  const savedId = await storeOpportunity(parsed, orgId, id, translations);
  if (!savedId) return { error: "forbidden" };
  scheduleTranslation(kind, savedId, parsed.data.description, parsed.data.descLang, translations);
  // 게시 중인 글을 고쳤으면 다시 심사 (AD-02)
  if (id) {
    await rescreenAfterEdit(kind, id);
    afterOppChange(kind, id, false);
  }

  redirect(`/${lang}/org/opportunities`);
}

/** 게시(OPEN) · 마감(CLOSED) · 임시저장(DRAFT) 전환 */
export async function setOpportunityStatus(formData: FormData) {
  const me = await currentOrgMember();
  if (!me) return;
  const status = String(formData.get("status") ?? "");
  if (status !== "OPEN" && status !== "CLOSED" && status !== "DRAFT") return;
  await changeOppStatus(me.org, me.user.id, String(formData.get("id") ?? ""), status);
  refresh();
}

export type PublishState = { published?: number; held?: number; skipped?: number } | undefined;

/** 임시 저장한 글을 오래된 것부터 게시한다 (일괄 등록 뒤). 요금제 한도에 닿으면 멈추고 나머지 수를 알려 준다 */
export async function publishDrafts(): Promise<PublishState> {
  const me = await currentOrgMember();
  const kind = me ? ORG_OPP_TYPE[me.org.type as keyof typeof ORG_OPP_TYPE] : null;
  if (!me || !kind) return undefined;
  const q = { where: { orgId: me.org.id, status: "DRAFT" }, orderBy: { createdAt: "asc" as const }, select: { id: true }, take: 200 };
  const rows = kind === "JOB" ? await db.jobPosting.findMany(q) : kind === "AGENCY_SERVICE" ? await db.agencyService.findMany(q) : await db.universityProgram.findMany(q);
  const n = { published: 0, held: 0, skipped: 0 };
  for (const r of rows) {
    const to = await changeOppStatus(me.org, me.user.id, r.id, "OPEN");
    if (to === "OPEN") n.published++;
    else if (to === "REVIEW") n.held++;
    else n.skipped++;
  }
  refresh();
  return n;
}
