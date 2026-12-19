"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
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
  FORBIDDEN_VISA_TYPES,
  JOB_CATEGORIES,
  KR_VISA_TYPES,
  ORG_OPP_TYPE,
  STUDY_LEVELS,
  isOneOf,
} from "@/lib/domain/catalog";

export type OppFormState = { error?: string } | undefined;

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

  if (kind === "JOB") {
    const p = jobSchema.safeParse(raw);
    if (!p.success) return { error: "invalid" };
    const d = p.data;
    const visaRaw = formData.getAll("visaTypes").map(String);
    if (visaRaw.some((v) => (FORBIDDEN_VISA_TYPES as readonly string[]).includes(v))) return { error: "forbiddenVisa" };
    const visaTypes = d.workCountry === "KR" ? many(formData, "visaTypes", KR_VISA_TYPES) : [];
    if (d.workCountry === "KR" && visaTypes.length === 0) return { error: "visaRequired" };
    if (d.salaryMax !== null && d.salaryMax < d.salaryMin) return { error: "salaryRange" };
    const data = { ...d, visaTypes, housing: raw.housing === "on" };
    if (id) {
      const r = await db.jobPosting.updateMany({ where: { id, orgId }, data });
      if (r.count === 0) return { error: "forbidden" };
    } else {
      await db.jobPosting.create({ data: { ...data, orgId, status: "DRAFT" } });
    }
  } else if (kind === "AGENCY_SERVICE") {
    const p = serviceSchema.safeParse(raw);
    if (!p.success) return { error: "invalid" };
    const levels = many(formData, "levels", STUDY_LEVELS);
    const consultLangs = many(formData, "consultLangs", CONSULT_LANGS);
    if (levels.length === 0 || consultLangs.length === 0) return { error: "invalid" };
    const data = {
      ...p.data,
      levels,
      consultLangs,
      scope: many(formData, "scope", AGENCY_SCOPES),
      branches: csv(formData.get("branches")),
      online: raw.online === "on",
    };
    if (id) {
      const r = await db.agencyService.updateMany({ where: { id, orgId }, data });
      if (r.count === 0) return { error: "forbidden" };
    } else {
      await db.agencyService.create({ data: { ...data, orgId, status: "DRAFT" } });
    }
  } else {
    const p = programSchema.safeParse(raw);
    if (!p.success) return { error: "invalid" };
    const data = { ...p.data, acceptsAgencyApplications: raw.acceptsAgencyApplications === "on" };
    if (id) {
      const r = await db.universityProgram.updateMany({ where: { id, orgId }, data });
      if (r.count === 0) return { error: "forbidden" };
    } else {
      await db.universityProgram.create({ data: { ...data, orgId, status: "DRAFT" } });
    }
  }

  redirect(`/${lang}/org/opportunities`);
}

/** 게시(OPEN) · 마감(CLOSED) · 임시저장(DRAFT) 전환. 게시는 인증된 기관만. */
export async function setOpportunityStatus(formData: FormData) {
  const me = await currentOrgMember();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!["OPEN", "CLOSED", "DRAFT"].includes(status)) return;
  if (status === "OPEN" && me.org.verifyStatus !== "VERIFIED") return;

  const where = { id, orgId: me.org.id };
  const kind = ORG_OPP_TYPE[me.org.type as keyof typeof ORG_OPP_TYPE];
  if (kind === "JOB") {
    // 게시 직전에 E-9 금지 규칙을 한 번 더 확인 (과거 데이터 방어)
    if (status === "OPEN") {
      const job = await db.jobPosting.findFirst({ where });
      if (!job || (job.workCountry === "KR" && (job.visaTypes.length === 0 || job.visaTypes.includes("E-9")))) return;
    }
    await db.jobPosting.updateMany({ where, data: { status } });
  } else if (kind === "AGENCY_SERVICE") {
    await db.agencyService.updateMany({ where, data: { status } });
  } else if (kind === "UNIV_PROGRAM") {
    await db.universityProgram.updateMany({ where, data: { status } });
  }
  await db.auditLog.create({ data: { actorId: me.user.id, action: `OPP_${status}`, target: `${kind}:${id}` } });
  refresh();
}
