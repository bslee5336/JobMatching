"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { currentCandidate } from "@/lib/auth/org";
import { getCurrentUser } from "@/lib/auth/session";
import { allow } from "@/lib/ratelimit";
import { adminIds } from "@/lib/billing";
import { notify } from "@/lib/notify";
import { mailConfigured, sendMail } from "@/lib/notify/mail";
import { appUrl, hashToken, newToken } from "@/lib/tokens";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { defaultLocale, isLocale } from "@/lib/i18n/config";
import { GUARDIAN_DAYS, GUARDIAN_RELATIONS, guardianDecisionOk, isMinor } from "@/lib/domain/trust";
import { fill } from "@/lib/format";

// CA-10 보호자 동의. 학생이 보호자 이메일을 넣으면 보호자에게 확인 링크를 보낸다.
// 메일이 설정되지 않았거나 보호자가 메일을 쓰지 않으면 운영자가 직접(전화 등) 확인해 승인한다.

const CONSENT_VERSION = "2026-12";

export type GuardianState = { error?: "forbidden" | "notMinor" | "invalid" | "self" | "rate"; ok?: boolean; mailed?: boolean } | undefined;

const Input = z.object({
  guardianName: z.string().trim().min(1).max(100),
  relation: z.enum(GUARDIAN_RELATIONS),
  guardianEmail: z.string().trim().toLowerCase().email().max(200),
});

export async function requestGuardianConsent(_prev: GuardianState, fd: FormData): Promise<GuardianState> {
  const me = await currentCandidate();
  if (!me) return { error: "forbidden" };
  if (!isMinor(me.profile.birthDate)) return { error: "notMinor" };
  const p = Input.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "invalid" };
  if (p.data.guardianEmail === me.user.email.toLowerCase()) return { error: "self" };
  if (!(await allow(`guardian:${me.user.id}`, 5, 86400))) return { error: "rate" };

  const token = newToken();
  // 이전 대기 요청은 닫는다 (링크 하나만 유효)
  await db.guardianConsent.updateMany({ where: { candidateId: me.profile.id, status: "PENDING" }, data: { status: "REVOKED", tokenHash: null, decidedAt: new Date(), decidedBy: "STUDENT" } });
  const g = await db.guardianConsent.create({
    data: { candidateId: me.profile.id, ...p.data, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + GUARDIAN_DAYS * 86400_000) },
  });
  await db.auditLog.create({ data: { actorId: me.user.id, action: "GUARDIAN_REQUESTED", target: `GuardianConsent:${g.id}` } });

  let mailed = false;
  if (mailConfigured()) {
    // 보호자는 베트남어를 기본으로 (학생 언어가 한국어·영어면 그 언어)
    const lang = isLocale(me.user.locale) ? me.user.locale : defaultLocale;
    const d = (await getDictionary(lang)).guardian;
    try {
      await sendMail(p.data.guardianEmail, d.mailSubject, fill(d.mailBody, { guardian: p.data.guardianName, student: me.user.name, link: `${appUrl()}/${lang}/guardian?t=${token}`, days: GUARDIAN_DAYS }));
      mailed = true;
    } catch (e) {
      console.error("[guardian] mail failed", e instanceof Error ? e.message : e);
    }
  }
  // 메일로 못 보냈으면 운영자 확인 대기열에 알린다
  if (!mailed) await notify(await adminIds(), "GUARDIAN_QUEUE", { title: me.user.name }, "/admin/guardians");
  refresh();
  return { ok: true, mailed };
}

/** 학생 본인이 철회 (대기 중 요청 취소 포함) */
export async function revokeGuardianConsent(fd: FormData) {
  const me = await currentCandidate();
  if (!me) return;
  const g = await db.guardianConsent.findFirst({ where: { id: String(fd.get("id") ?? ""), candidateId: me.profile.id } });
  if (!g || !guardianDecisionOk(g.status, "REVOKED")) return;
  await decide(g.id, g.status, "REVOKED", "STUDENT", null);
  await db.consent.updateMany({ where: { userId: me.user.id, kind: "GUARDIAN", revokedAt: null }, data: { revokedAt: new Date() } });
  refresh();
}

async function decide(id: string, from: string, to: "APPROVED" | "DECLINED" | "REVOKED", by: string, note: string | null) {
  const r = await db.guardianConsent.updateMany({ where: { id, status: from }, data: { status: to, decidedAt: new Date(), decidedBy: by, tokenHash: null, note } });
  return r.count > 0;
}

async function afterDecision(g: { id: string; candidateId: string }, to: "APPROVED" | "DECLINED", actorId: string | null) {
  const c = await db.candidateProfile.findUnique({ where: { id: g.candidateId }, select: { userId: true } });
  if (!c) return;
  if (to === "APPROVED") await db.consent.create({ data: { userId: c.userId, kind: "GUARDIAN", version: CONSENT_VERSION } });
  // 보호자는 계정이 없으므로 학생 기록에 '보호자가 했다'고 남긴다
  await db.auditLog.create({ data: { actorId: actorId ?? c.userId, action: `GUARDIAN_${to}`, target: `GuardianConsent:${g.id}`, meta: { by: actorId ? "ADMIN" : "GUARDIAN" } } });
  await notify([c.userId], to === "APPROVED" ? "GUARDIAN_APPROVED" : "GUARDIAN_DECLINED", {}, "/profile#guardian");
}

export type GuardianDecisionState = { error?: "invalid" | "expired" | "confirm"; done?: "APPROVED" | "DECLINED" } | undefined;

/** 보호자가 메일 링크에서 승인·거절 (로그인 없음, 토큰으로 확인) */
export async function guardianRespond(_prev: GuardianDecisionState, fd: FormData): Promise<GuardianDecisionState> {
  const token = String(fd.get("t") ?? "");
  const decision = String(fd.get("decision") ?? "");
  if (token.length < 20 || (decision !== "APPROVED" && decision !== "DECLINED")) return { error: "invalid" };
  const g = await db.guardianConsent.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!g || g.status !== "PENDING") return { error: "invalid" };
  if (g.expiresAt < new Date()) return { error: "expired" };
  if (decision === "APPROVED" && fd.get("confirm") !== "on") return { error: "confirm" };
  if (!(await decide(g.id, "PENDING", decision, "GUARDIAN", null))) return { error: "invalid" };
  await afterDecision(g, decision, null);
  return { done: decision };
}

/** 운영자가 직접 확인(전화·서류)한 뒤 승인·거절 — 확인 방법을 적는다 */
export async function adminDecideGuardian(fd: FormData) {
  const me = await getCurrentUser();
  if (me?.role !== "ADMIN") return;
  const id = String(fd.get("id") ?? "");
  const decision = String(fd.get("decision") ?? "");
  const note = String(fd.get("note") ?? "").trim().slice(0, 500);
  if ((decision !== "APPROVED" && decision !== "DECLINED") || note.length < 2) return;
  const g = await db.guardianConsent.findUnique({ where: { id } });
  if (!g || g.status !== "PENDING") return;
  if (!(await decide(g.id, "PENDING", decision, me.id, note))) return;
  await afterDecision(g, decision, me.id);
  refresh();
}
