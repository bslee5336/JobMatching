"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { currentCandidate } from "@/lib/auth/org";
import { refreshCompleteness } from "@/lib/candidate";
import { runCandidateMatching } from "@/lib/matching/engine";
import { CURRENCIES, EDU_LEVELS, GOALS, JOB_CATEGORIES, KR_GRAD_LEVELS, LANGUAGE_TESTS, STUDY_LEVELS, COUNTRIES, isOneOf } from "@/lib/domain/catalog";
import { removeVideoFile } from "@/lib/video";

export type FormState = { error?: string; ok?: boolean } | undefined;

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);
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
const list = (formData: FormData, key: string, allowed: readonly string[]) =>
  formData.getAll(key).filter((v): v is string => isOneOf(allowed, v));
const csv = (v: FormDataEntryValue | null) =>
  String(v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20);

const profileSchema = z.object({
  name: z.string().trim().min(1).max(100),
  birthDate: z
    .string()
    .trim()
    .transform((v) => (v ? new Date(v) : null))
    .refine((d) => d === null || (!Number.isNaN(d.getTime()) && d.getFullYear() > 1940 && d < new Date())),
  residence: optText(100),
  phone: optText(30),
  summary: optText(2000),
  highestEdu: z
    .string()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || isOneOf(EDU_LEVELS, v)),
  experienceMonths: optInt(600),
  minSalary: optInt(1_000_000_000),
  salaryCurrency: z.string().refine((v) => v === "" || isOneOf(CURRENCIES, v)),
  currentVisa: optText(20),
  intake: optText(20),
  budgetKrwPerYear: optInt(1_000_000_000),
  provableFundsUsd: optInt(10_000_000),
  gpa: optFloat(4.5),
  krGradUniversity: optText(200),
  krGradLevel: z
    .string()
    .transform((v) => v || null)
    .refine((v) => v === null || isOneOf(KR_GRAD_LEVELS, v)),
  krGradDate: z
    .string()
    .trim()
    .transform((v) => v || null)
    .refine((v) => v === null || /^\d{4}-(0[1-9]|1[0-2])$/.test(v)),
});

export async function saveProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await currentCandidate();
  if (!me) return { error: "forbidden" };

  const parsed = profileSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "invalid" };
  const v = parsed.data;

  const goals = list(formData, "goals", GOALS);
  const workCountries = list(formData, "workCountries", COUNTRIES);
  const jobCategories = list(formData, "jobCategories", JOB_CATEGORIES);
  const levels = list(formData, "studyLevels", STUDY_LEVELS);
  const id = me.profile.id;

  const job = { workCountries, jobCategories, minSalary: v.minSalary, salaryCurrency: v.salaryCurrency || null, currentVisa: v.currentVisa };
  const study = {
    levels,
    majors: csv(formData.get("majors")),
    regions: [] as string[],
    intake: v.intake,
    budgetKrwPerYear: v.budgetKrwPerYear,
    provableFundsUsd: v.provableFundsUsd,
    gpa: v.gpa,
  };

  await db.$transaction([
    db.user.update({ where: { id: me.user.id }, data: { name: v.name } }),
    db.candidateProfile.update({
      where: { id },
      data: {
        birthDate: v.birthDate,
        residence: v.residence,
        phone: v.phone,
        summary: v.summary,
        summaryLang: v.summary ? me.user.locale : null,
        highestEdu: v.highestEdu,
        experienceMonths: v.experienceMonths,
        // 검증된 값을 바꾸면 검증 표시를 내린다 (새 증빙으로 다시 검증)
        ...(v.highestEdu !== me.profile.highestEdu ? { eduVerifiedAt: null } : {}),
        ...(v.experienceMonths !== me.profile.experienceMonths ? { expVerifiedAt: null } : {}),
        skills: csv(formData.get("skills")),
        goals,
        // 학위와 졸업 시기가 모두 있어야 졸업생으로 본다
        krGradUniversity: v.krGradUniversity,
        krGradLevel: v.krGradLevel,
        krGradDate: v.krGradDate,
      },
    }),
    db.jobPreference.upsert({ where: { candidateId: id }, create: { candidateId: id, ...job }, update: job }),
    db.studyPreference.upsert({ where: { candidateId: id }, create: { candidateId: id, ...study }, update: study }),
  ]);
  await refreshCompleteness(id);
  // 프로필이 바뀌면 응답을 보낸 뒤 추천을 다시 계산한다 (docs/04 §7). 실패해도 저장에는 영향 없음.
  const userId = me.user.id;
  after(() => runCandidateMatching(userId).catch((e) => console.error("[matching] after profile save", e)));
  refresh();
  return { ok: true };
}

const scoreSchema = z.object({
  test: z.string().refine((v) => isOneOf(LANGUAGE_TESTS, v)),
  value: z.coerce.number().finite().min(0).max(120),
  takenAt: z
    .string()
    .transform((v) => new Date(v))
    .refine((d) => !Number.isNaN(d.getTime()) && d <= new Date()),
});

export async function addLanguageScore(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await currentCandidate();
  if (!me) return { error: "forbidden" };
  const parsed = scoreSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "invalid" };
  const { test, value, takenAt } = parsed.data;

  // TOPIK은 급수(1~6), 그 외는 점수
  const isTopik = test.startsWith("TOPIK");
  if (isTopik && !(Number.isInteger(value) && value >= 1 && value <= 6)) return { error: "invalid" };
  if (test === "IELTS" && value > 9) return { error: "invalid" };

  await db.languageScore.create({
    data: { candidateId: me.profile.id, test, level: isTopik ? value : null, score: isTopik ? null : value, takenAt },
  });
  await refreshCompleteness(me.profile.id);
  refresh();
  return { ok: true };
}

export async function removeLanguageScore(formData: FormData) {
  const me = await currentCandidate();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  await db.languageScore.deleteMany({ where: { id, candidateId: me.profile.id } });
  await refreshCompleteness(me.profile.id);
  refresh();
}

/** 영상 자기소개 삭제 */
export async function removeVideo() {
  const me = await currentCandidate();
  if (!me || !me.profile.videoFile) return;
  const file = me.profile.videoFile;
  await db.candidateProfile.update({ where: { id: me.profile.id }, data: { videoFile: null, videoMime: null, videoSize: null, videoUploadedAt: null } });
  await db.videoTranscript.deleteMany({ where: { candidateId: me.profile.id } });
  await removeVideoFile(file);
  refresh();
}
