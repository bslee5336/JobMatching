"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { currentOrgMember } from "@/lib/auth/org";
import { isLocale } from "@/lib/i18n/config";
import {
  AGENCY_SCOPES,
  CONSULT_LANGS,
  COUNTRIES,
  CURRENCIES,
  EDU_LEVELS,
  JOB_CATEGORIES,
  KR_VISA_TYPES,
  ORG_OPP_TYPE,
  STUDY_LEVELS,
  isOneOf,
  type OppTypeCode,
} from "@/lib/domain/catalog";
import { aiConfigured } from "@/lib/ai/claude";
import { policy } from "@/lib/rules";
import { loadOppRow, rescreenAfterEdit, screenForPublish, setOppStatus } from "@/lib/moderation";
import { isPast, parseDeadline } from "@/lib/domain/deadline";
import { afterOppChange } from "@/lib/matching/live";
import { translateAll, type Lang } from "@/lib/ai/translate";
import { draftPosting, type PostingValues, type PostingWarning } from "@/lib/ai/posting";
import { aiToolsAllowed, canOpenAnother } from "@/lib/billing";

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

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const optInt = (max: number) =>
  z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((v) => v === null || (Number.isInteger(v) && v >= 0 && v <= max));
const optFloat = (max: number) =>
  z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((v) => v === null || (Number.isFinite(v) && v >= 0 && v <= max));
const reqInt = (max: number) => z.coerce.number().int().min(0).max(max);
const enumOf = (list: readonly string[]) => z.string().refine((v) => isOneOf(list, v));
const optEnum = (list: readonly string[]) =>
  z
    .string()
    .transform((v) => v || null)
    .refine((v) => v === null || isOneOf(list, v));
const localeEnum = z.enum(["ko", "vi", "en"]);
const many = (fd: FormData, key: string, allowed: readonly string[]) => [...new Set(fd.getAll(key).filter((v): v is string => isOneOf(allowed, v)))];
const csv = (v: FormDataEntryValue | null) =>
  String(v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20);

const jobSchema = z.object({
  title: text(2, 200),
  category: enumOf(JOB_CATEGORIES),
  workCountry: enumOf(COUNTRIES),
  minTopik: optInt(6),
  minExperienceMonths: optInt(600),
  minEdu: optEnum(EDU_LEVELS),
  salaryMin: reqInt(10_000_000_000),
  salaryMax: optInt(10_000_000_000),
  currency: enumOf(CURRENCIES),
  region: text(1, 100),
  headcount: optInt(9999),
  description: text(10, 5000),
  descLang: localeEnum,
});

const serviceSchema = z.object({
  title: text(2, 200),
  feeAmount: reqInt(10_000_000_000),
  feeCurrency: enumOf(CURRENCIES),
  description: text(10, 5000),
  descLang: localeEnum,
});

const programSchema = z.object({
  title: text(2, 200),
  level: enumOf(STUDY_LEVELS),
  major: z
    .string()
    .trim()
    .max(100)
    .transform((v) => v || null),
  intake: z.string().trim().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  durationWeeks: optInt(520),
  minEdu: optEnum(EDU_LEVELS),
  minTopik: optInt(6),
  minIelts: optFloat(9),
  minGpa: optFloat(4.5),
  tuitionKrwPerSem: reqInt(1_000_000_000),
  dormKrwPerSem: optInt(1_000_000_000),
  minFundsUsd: optInt(10_000_000),
  headcount: optInt(9999),
  description: z.string().trim().max(5000),
  descLang: localeEnum,
});

/** 새 기회 등록 또는 수정. 기회 유형은 기관 유형으로 서버에서 결정한다. */
export async function saveOpportunity(_prev: OppFormState, formData: FormData): Promise<OppFormState> {
  const me = await currentOrgMember();
  if (!me) return { error: "forbidden" };
  const lang = String(formData.get("lang") ?? "");
  if (!isLocale(lang)) return { error: "invalid" };
  const id = String(formData.get("id") ?? "") || null;
  const raw = Object.fromEntries(formData);
  const orgId = me.org.id;
  const kind = ORG_OPP_TYPE[me.org.type as keyof typeof ORG_OPP_TYPE];
  if (!kind) return { error: "unsupported" };

  // 모집 마감 (공고·과정): 지난 날짜는 받지 않는다
  const closesAt = parseDeadline(String(formData.get("closesAt") ?? ""));
  if (kind !== "AGENCY_SERVICE" && (closesAt === undefined || isPast(closesAt))) return { error: "deadline" };

  if (kind === "JOB") {
    const p = jobSchema.safeParse(raw);
    if (!p.success) return { error: "invalid" };
    const d = p.data;
    const visaRaw = formData.getAll("visaTypes").map(String);
    if (visaRaw.some((v) => policy().forbiddenVisas.includes(v))) return { error: "forbiddenVisa" };
    const visaTypes = d.workCountry === "KR" ? many(formData, "visaTypes", KR_VISA_TYPES) : [];
    if (d.workCountry === "KR" && visaTypes.length === 0) return { error: "visaRequired" };
    if (d.salaryMax !== null && d.salaryMax < d.salaryMin) return { error: "salaryRange" };
    const translations = translationsFrom(formData, d.description, d.descLang);
    const data = { ...d, closesAt, visaTypes, housing: raw.housing === "on", translations };
    let savedId = id;
    if (id) {
      const r = await db.jobPosting.updateMany({ where: { id, orgId, status: { not: "REMOVED" } }, data });
      if (r.count === 0) return { error: "forbidden" };
    } else {
      savedId = (await db.jobPosting.create({ data: { ...data, orgId, status: "DRAFT" } })).id;
    }
    scheduleTranslation(kind, savedId!, d.description, d.descLang, translations);
  } else if (kind === "AGENCY_SERVICE") {
    const p = serviceSchema.safeParse(raw);
    if (!p.success) return { error: "invalid" };
    const levels = many(formData, "levels", STUDY_LEVELS);
    const consultLangs = many(formData, "consultLangs", CONSULT_LANGS);
    if (levels.length === 0 || consultLangs.length === 0) return { error: "invalid" };
    const translations = translationsFrom(formData, p.data.description, p.data.descLang);
    const data = {
      ...p.data,
      levels,
      consultLangs,
      scope: many(formData, "scope", AGENCY_SCOPES),
      branches: csv(formData.get("branches")),
      online: raw.online === "on",
      translations,
    };
    let savedId = id;
    if (id) {
      const r = await db.agencyService.updateMany({ where: { id, orgId, status: { not: "REMOVED" } }, data });
      if (r.count === 0) return { error: "forbidden" };
    } else {
      savedId = (await db.agencyService.create({ data: { ...data, orgId, status: "DRAFT" } })).id;
    }
    scheduleTranslation(kind, savedId!, p.data.description, p.data.descLang, translations);
  } else {
    const p = programSchema.safeParse(raw);
    if (!p.success) return { error: "invalid" };
    const translations = translationsFrom(formData, p.data.description, p.data.descLang);
    const data = { ...p.data, closesAt, acceptsAgencyApplications: raw.acceptsAgencyApplications === "on", translations };
    let savedId = id;
    if (id) {
      const r = await db.universityProgram.updateMany({ where: { id, orgId, status: { not: "REMOVED" } }, data });
      if (r.count === 0) return { error: "forbidden" };
    } else {
      savedId = (await db.universityProgram.create({ data: { ...data, orgId, status: "DRAFT" } })).id;
    }
    scheduleTranslation(kind, savedId!, p.data.description, p.data.descLang, translations);
  }
  // 게시 중인 글을 고쳤으면 다시 심사 (AD-02)
  if (id) {
    await rescreenAfterEdit(kind, id);
    afterOppChange(kind, id, false);
  }

  redirect(`/${lang}/org/opportunities`);
}

/** 게시(OPEN) · 마감(CLOSED) · 임시저장(DRAFT) 전환. 게시는 인증된 기관만, 게시 전 심사(AD-02).
 *  REVIEW(심사 중)에서는 고친 뒤 다시 게시하거나 내릴 수만 있고, REMOVED(운영자 삭제)는 바꿀 수 없다. */
export async function setOpportunityStatus(formData: FormData) {
  const me = await currentOrgMember();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!["OPEN", "CLOSED", "DRAFT"].includes(status)) return;
  if (status === "OPEN" && me.org.verifyStatus !== "VERIFIED") return;

  const where = { id, orgId: me.org.id };
  const kind = ORG_OPP_TYPE[me.org.type as keyof typeof ORG_OPP_TYPE] as OppTypeCode | undefined;
  if (!kind) return;
  const current = await loadOppRow(kind, id);
  if (!current || current.orgId !== me.org.id || current.status === "REMOVED") return;
  // 요금제 한도: 이미 게시 중인 것을 다시 게시하는 경우는 세지 않는다
  if (status === "OPEN" && current.status !== "OPEN" && !(await canOpenAnother(me.org))) return;
  // 게시 직전에 금지 비자 규칙을 한 번 더 확인 (과거 데이터 방어)
  if (kind === "JOB" && status === "OPEN") {
    const job = await db.jobPosting.findFirst({ where });
    if (!job || (job.workCountry === "KR" && (job.visaTypes.length === 0 || job.visaTypes.some((v) => policy().forbiddenVisas.includes(v))))) return;
  }
  // 마감일이 지난 글은 날짜를 고친 뒤에만 다시 연다
  if (status === "OPEN" && isPast(current.closesAt)) return;
  let next = status;
  if (status === "OPEN" && current.status !== "OPEN") next = await screenForPublish(kind, id);
  const moved = await setOppStatus(kind, id, next, [current.status]);
  if (moved && next === "OPEN" && current.status !== "OPEN") afterOppChange(kind, id, true);
  await db.auditLog.create({ data: { actorId: me.user.id, action: `OPP_${next}`, target: `${kind}:${id}` } });
  refresh();
}
