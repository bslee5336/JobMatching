"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { db } from "@/lib/db";
import { currentCandidate, currentOrgMember } from "@/lib/auth/org";
import { aiConfigured } from "@/lib/ai/claude";
import { finishRun, startRun } from "@/lib/ai/runs";
import { refreshCompleteness } from "@/lib/candidate";
import { runCandidateMatching, runOrgMatching } from "@/lib/matching/engine";
import { afterCandidateChange, shareWithOrgs } from "@/lib/matching/live";
import { extractProfile, type Extraction } from "@/lib/matching/extract";
import { getOpportunity } from "@/lib/opportunities";
import { isOneOf, OPP_TYPES } from "@/lib/domain/catalog";

export type MatchState = { error?: string; ok?: boolean; source?: "AI" | "RULES"; status?: string } | undefined;

const AI_CONSENT_VERSION = "2026-12";

export async function setAiConsent(formData: FormData) {
  const me = await currentCandidate();
  if (!me) return;
  const grant = formData.get("grant") === "1";
  if (grant) {
    const has = await db.consent.findFirst({ where: { userId: me.user.id, kind: "AI_PROCESSING", revokedAt: null } });
    if (!has) await db.consent.create({ data: { userId: me.user.id, kind: "AI_PROCESSING", version: AI_CONSENT_VERSION } });
  } else {
    await db.consent.updateMany({ where: { userId: me.user.id, kind: "AI_PROCESSING", revokedAt: null }, data: { revokedAt: new Date() } });
  }
  await db.auditLog.create({ data: { actorId: me.user.id, action: grant ? "AI_CONSENT_GRANTED" : "AI_CONSENT_REVOKED", target: `User:${me.user.id}` } });
  refresh();
}

export async function refreshMyMatches(): Promise<MatchState> {
  const me = await currentCandidate();
  if (!me) return { error: "forbidden" };
  const r = await runCandidateMatching(me.user.id);
  // 맞는 공고를 낸 기업·대학의 추천 목록에도 바로 반영한다
  after(() => shareWithOrgs(me.profile.id));
  refresh();
  return r ? { ok: true, source: r.source, status: r.status } : { error: "noProfile" };
}

export async function matchFeedback(formData: FormData) {
  const me = await currentCandidate();
  const org = me ? null : await currentOrgMember();
  const id = String(formData.get("id") ?? "");
  const value = Number(formData.get("value"));
  if (![1, -1, 0].includes(value)) return;
  const reason = String(formData.get("reason") ?? "").slice(0, 200) || null;
  // 본인 추천(후보자) 또는 자기 기관 역추천만 평가할 수 있다
  const where = me ? { id, direction: "TO_CANDIDATE", candidateId: me.profile.id } : org ? { id, direction: "TO_ORG", orgId: org.org.id } : null;
  if (!where) return;
  await db.match.updateMany({ where, data: { feedback: value === 0 ? null : value, feedbackReason: value === 0 ? null : reason } });
  refresh();
}

export async function refreshOrgMatches(_prev: MatchState, formData: FormData): Promise<MatchState> {
  const me = await currentOrgMember();
  if (!me) return { error: "forbidden" };
  const type = String(formData.get("type") ?? "");
  const id = String(formData.get("id") ?? "");
  if (!isOneOf(OPP_TYPES, type)) return { error: "invalid" };
  const opp = await getOpportunity(type, id, false);
  if (!opp || opp.data.org.id !== me.org.id) return { error: "forbidden" };
  const r = await runOrgMatching(opp);
  refresh();
  return { ok: true, source: r.source, status: r.status };
}

// ───────── 자기소개 → 구조화 (사용자 확인 후 반영) ─────────

export type ExtractState = { error?: string; extractionId?: string; extraction?: Extraction } | undefined;

export async function extractFromSummary(_prev: ExtractState, formData: FormData): Promise<ExtractState> {
  const me = await currentCandidate();
  if (!me) return { error: "forbidden" };
  if (!aiConfigured()) return { error: "aiUnavailable" };
  const consent = await db.consent.findFirst({ where: { userId: me.user.id, kind: "AI_PROCESSING", revokedAt: null } });
  if (!consent) return { error: "aiConsent" };
  const text = String(formData.get("text") ?? me.profile.summary ?? "").trim();
  if (text.length < 20) return { error: "tooShort" };

  const run = await startRun("EXTRACT_PROFILE", me.profile.id);
  const r = await extractProfile(text);
  await finishRun(run.id, { status: r.status, model: r.model, usage: r.usage, error: r.status === "OK" ? null : r.error });
  if (r.status !== "OK") return { error: r.status === "REFUSED" ? "aiRefused" : "aiError" };
  const row = await db.profileExtraction.create({ data: { candidateId: me.profile.id, source: text, output: r.extraction } });
  return { extractionId: row.id, extraction: r.extraction };
}

/** 사용자가 체크한 필드만 프로필에 반영한다 */
export async function applyExtraction(formData: FormData) {
  const me = await currentCandidate();
  if (!me) return;
  const id = String(formData.get("extractionId") ?? "");
  const row = await db.profileExtraction.findFirst({ where: { id, candidateId: me.profile.id, status: "PENDING" } });
  if (!row) return;
  const e = row.output as Extraction;
  const pick = new Set(formData.getAll("field").map(String));
  const pid = me.profile.id;
  const current = await db.candidateProfile.findUniqueOrThrow({ where: { id: pid }, include: { jobPreference: true, studyPreference: true } });
  const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];

  await db.$transaction([
    db.candidateProfile.update({
      where: { id: pid },
      data: {
        ...(pick.has("skills") ? { skills: union(current.skills, e.skills).slice(0, 20) } : {}),
        ...(pick.has("experienceMonths") && e.experienceMonths != null ? { experienceMonths: e.experienceMonths } : {}),
        ...(pick.has("highestEdu") && e.highestEdu ? { highestEdu: e.highestEdu } : {}),
        ...(pick.has("goals") ? { goals: union(current.goals, e.goals) } : {}),
      },
    }),
    ...(pick.has("jobCategories")
      ? [db.jobPreference.upsert({ where: { candidateId: pid }, create: { candidateId: pid, workCountries: [], jobCategories: e.jobCategories }, update: { jobCategories: union(current.jobPreference?.jobCategories ?? [], e.jobCategories) } })]
      : []),
    ...(pick.has("studyLevels") || pick.has("majors")
      ? [
          db.studyPreference.upsert({
            where: { candidateId: pid },
            create: { candidateId: pid, levels: pick.has("studyLevels") ? e.studyLevels : [], majors: pick.has("majors") ? e.majors : [], regions: [] },
            update: {
              ...(pick.has("studyLevels") ? { levels: union(current.studyPreference?.levels ?? [], e.studyLevels) } : {}),
              ...(pick.has("majors") ? { majors: union(current.studyPreference?.majors ?? [], e.majors).slice(0, 20) } : {}),
            },
          }),
        ]
      : []),
    db.profileExtraction.update({ where: { id: row.id }, data: { status: pick.size ? "APPLIED" : "DISCARDED" } }),
  ]);
  await refreshCompleteness(pid);
  afterCandidateChange(me.user.id, pid);
  refresh();
}
