// 공고·서비스·과정 입력 검사 (화면 등록과 엑셀 일괄 등록이 함께 쓴다) — 순수 함수
import { z } from "zod";
import { AGENCY_SCOPES, CONSULT_LANGS, COUNTRIES, CURRENCIES, EDU_LEVELS, JOB_CATEGORIES, KR_VISA_TYPES, STUDY_LEVELS, isOneOf, type OppTypeCode } from "@/lib/domain/catalog";
import { isPast, parseDeadline } from "@/lib/domain/deadline";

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

export type OppError = "invalid" | "deadline" | "forbiddenVisa" | "visaRequired" | "salaryRange";

export function parseOpportunity(kind: OppTypeCode, fd: FormData, forbiddenVisas: readonly string[]) {
  const raw = Object.fromEntries(fd);
  const fail = (error: OppError, fields: string[] = []) => ({ error, fields });
  const bad = (e: z.ZodError) => fail("invalid", [...new Set(e.issues.map((i) => String(i.path[0])))]);
  // 모집 마감 (공고·과정): 지난 날짜는 받지 않는다
  const closesAt = parseDeadline(String(fd.get("closesAt") ?? ""));
  if (kind !== "AGENCY_SERVICE" && (closesAt === undefined || isPast(closesAt))) return fail("deadline", ["closesAt"]);
  if (kind === "JOB") {
    const p = jobSchema.safeParse(raw);
    if (!p.success) return bad(p.error);
    const d = p.data;
    if (fd.getAll("visaTypes").map(String).some((v) => forbiddenVisas.includes(v))) return fail("forbiddenVisa", ["visaTypes"]);
    const visaTypes = d.workCountry === "KR" ? many(fd, "visaTypes", KR_VISA_TYPES) : [];
    if (d.workCountry === "KR" && visaTypes.length === 0) return fail("visaRequired", ["visaTypes"]);
    if (d.salaryMax !== null && d.salaryMax < d.salaryMin) return fail("salaryRange", ["salaryMax"]);
    return { kind, data: { ...d, closesAt: closesAt ?? null, visaTypes, housing: raw.housing === "on" } };
  }
  if (kind === "AGENCY_SERVICE") {
    const p = serviceSchema.safeParse(raw);
    if (!p.success) return bad(p.error);
    const levels = many(fd, "levels", STUDY_LEVELS);
    const consultLangs = many(fd, "consultLangs", CONSULT_LANGS);
    if (levels.length === 0) return fail("invalid", ["levels"]);
    if (consultLangs.length === 0) return fail("invalid", ["consultLangs"]);
    return { kind, data: { ...p.data, levels, consultLangs, scope: many(fd, "scope", AGENCY_SCOPES), branches: csv(fd.get("branches")), online: raw.online === "on" } };
  }
  const p = programSchema.safeParse(raw);
  if (!p.success) return bad(p.error);
  return { kind, data: { ...p.data, closesAt: closesAt ?? null, acceptsAgencyApplications: raw.acceptsAgencyApplications === "on" } };
}

export type ParsedOpp = Exclude<ReturnType<typeof parseOpportunity>, { error: OppError }>;
