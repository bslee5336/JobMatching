"use server";

import { headers } from "next/headers";
import { allow, clientIp } from "@/lib/ratelimit";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { currentCandidate, currentOrgMember } from "@/lib/auth/org";
import { hashPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { workerCount } from "@/lib/billing";
import { limitsOf } from "@/lib/domain/billing";
import { EDU_LEVELS, JOB_CATEGORIES, isOneOf } from "@/lib/domain/catalog";
import { DEPLOYABLE_APP, toggleDeploymentStep } from "@/lib/domain/workflow";
import { refreshCompleteness } from "@/lib/candidate";
import { CONSENT_VERSION } from "@/lib/linkage";
import { CLAIM_DAYS, CLAIM_MAX_ATTEMPTS, hasLaborDelegation, hashClaimCode, isKrJobApplication, laborKind, newClaimCode } from "@/lib/labor";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { defaultLocale, isLocale, type Locale } from "@/lib/i18n/config";
import { fill } from "@/lib/format";
import { mailConfigured, sendMail } from "@/lib/notify/mail";
import { notify, orgMemberIds } from "@/lib/notify";
import { orgNames } from "@/lib/notify/text";

// LA-01~03: 인가 송출기관의 근로자 대리 등록(본인 코드 확인 필수), 위임, 출국 전 송출 절차 관리

export type LaborState = { error?: string; done?: boolean; v?: number } | undefined;

const audit = (actorId: string, action: string, target: string, meta?: object) => db.auditLog.create({ data: { actorId, action, target, meta } });

async function currentAgent() {
  const me = await currentOrgMember();
  return me && me.org.type === "LABOR_AGENT" && me.org.verifyStatus === "VERIFIED" ? me : null;
}

function appUrl() {
  return (process.env.APP_URL ?? "").replace(/\/$/, "");
}

/** 본인 확인 코드 메일 (받는 사람 언어) */
async function sendClaimMail(email: string, locale: Locale, code: string, agentName: string) {
  const dict = await getDictionary(locale);
  const m = dict.labor.mail;
  const url = `${appUrl()}/${locale}/claim`;
  await sendMail(email, `[K-Bridge VN] ${m.subject}`, fill(m.body, { agent: agentName, code, url, days: CLAIM_DAYS }));
}

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

const workerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().email().max(200),
  locale: z.enum(["vi", "ko", "en"]),
  phone: optText(30),
  residence: optText(100),
  birthDate: z
    .string()
    .trim()
    .transform((v) => (v ? new Date(v) : null))
    .refine((d) => d === null || (!Number.isNaN(d.getTime()) && d.getFullYear() > 1940 && d < new Date())),
  highestEdu: z
    .string()
    .transform((v) => v || null)
    .refine((v) => v === null || isOneOf(EDU_LEVELS, v)),
  experienceMonths: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 600)),
  topik: z.coerce.number().int().min(0).max(6),
  skills: z.string().trim().max(500),
});

/** LA-02: 송출기관이 근로자를 대리 등록한다. 계정은 본인이 메일 코드로 확인해야 열린다. */
export async function registerWorker(_prev: LaborState, formData: FormData): Promise<LaborState> {
  const me = await currentAgent();
  if (!me) return { error: "forbidden" };
  if (!mailConfigured()) return { error: "mailRequired" };
  if ((await workerCount(me.org.id)) >= limitsOf(me.org).workers) return { error: "limit" };
  const p = workerSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: "invalid" };
  const d = p.data;
  if (formData.get("confirmConsent") !== "on") return { error: "consent" };
  if (await db.user.findUnique({ where: { email: d.email }, select: { id: true } })) return { error: "emailTaken" };

  const jobCategories = formData.getAll("jobCategories").filter((v): v is string => isOneOf(JOB_CATEGORIES, v));
  const skills = d.skills
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20);
  const code = newClaimCode();
  let userId = "";
  try {
    userId = await db.$transaction(async (tx) => {
      // 비밀번호가 없는 계정: 본인이 코드를 확인하며 비밀번호를 정한다 ("!"는 어떤 비밀번호와도 맞지 않음)
      const u = await tx.user.create({ data: { email: d.email, name: d.name, role: "CANDIDATE", locale: d.locale, passwordHash: "!", status: "PENDING_CLAIM" } });
      const profile = await tx.candidateProfile.create({
        data: {
          userId: u.id,
          phone: d.phone,
          residence: d.residence,
          birthDate: d.birthDate,
          highestEdu: d.highestEdu,
          experienceMonths: d.experienceMonths,
          skills,
          goals: ["JOB_KR"],
          jobPreference: { create: { workCountries: ["KR"], jobCategories } },
        },
      });
      if (d.topik > 0) await tx.languageScore.create({ data: { candidateId: profile.id, test: "TOPIK_II", level: d.topik, takenAt: new Date() } });
      await tx.proxyRegistration.create({
        data: { orgId: me.org.id, userId: u.id, codeHash: hashClaimCode(u.id, code), expiresAt: new Date(Date.now() + CLAIM_DAYS * 86_400_000), createdById: me.user.id },
      });
      return u.id;
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { error: "emailTaken" };
    throw e;
  }
  const profile = await db.candidateProfile.findUniqueOrThrow({ where: { userId }, select: { id: true } });
  await refreshCompleteness(profile.id);
  await audit(me.user.id, "WORKER_REGISTERED", `User:${userId}`, { org: me.org.id });
  try {
    await sendClaimMail(d.email, d.locale, code, me.org.nameVi || me.org.nameKo);
  } catch (e) {
    console.error("[labor] claim mail", e instanceof Error ? e.message : e);
    return { error: "mailFailed" };
  }
  refresh();
  return { done: true, v: Date.now() };
}

/** 확인 코드를 새로 보낸다 (시도 횟수·기한 초기화) */
export async function resendClaimCode(formData: FormData) {
  const me = await currentAgent();
  if (!me || !mailConfigured()) return;
  const id = String(formData.get("id") ?? "");
  const reg = await db.proxyRegistration.findFirst({ where: { id, orgId: me.org.id, claimedAt: null }, include: { user: { select: { email: true, locale: true } } } });
  if (!reg) return;
  const code = newClaimCode();
  await db.proxyRegistration.update({ where: { id }, data: { codeHash: hashClaimCode(reg.userId, code), attempts: 0, expiresAt: new Date(Date.now() + CLAIM_DAYS * 86_400_000), sentAt: new Date() } });
  await sendClaimMail(reg.user.email, isLocale(reg.user.locale) ? reg.user.locale : defaultLocale, code, me.org.nameVi || me.org.nameKo).catch((e) => console.error("[labor] resend", e instanceof Error ? e.message : e));
  refresh();
}

/** 본인 확인 전 대리 등록 취소 — 아직 열리지 않은 계정과 입력한 프로필을 지운다 */
export async function cancelRegistration(formData: FormData) {
  const me = await currentAgent();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  const reg = await db.proxyRegistration.findFirst({ where: { id, orgId: me.org.id, claimedAt: null }, include: { user: { select: { status: true } } } });
  if (!reg || reg.user.status !== "PENDING_CLAIM") return;
  await db.user.deleteMany({ where: { id: reg.userId, status: "PENDING_CLAIM" } });
  await audit(me.user.id, "WORKER_REGISTRATION_CANCELLED", `User:${reg.userId}`);
  refresh();
}

const claimSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  code: z.string().trim().regex(/^\d{6}$/),
  password: z.string().min(8).max(200),
  lang: z.string(),
});

/** 근로자 본인: 메일로 받은 코드로 계정을 열고 비밀번호·동의를 정한다 */
export async function claimAccount(_prev: LaborState, formData: FormData): Promise<LaborState> {
  const p = claimSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: "invalid" };
  const lang = isLocale(p.data.lang) ? p.data.lang : defaultLocale;
  if (formData.get("consentPrivacy") !== "on" || formData.get("consentCrossBorder") !== "on" || formData.get("consentLabor") !== "on") return { error: "consent" };

  if (!(await allow(`claim:ip:${clientIp(await headers())}`, 20, 3600))) return { error: "rate" };
  const user = await db.user.findUnique({ where: { email: p.data.email }, include: { registration: true } });
  const reg = user?.registration;
  // 계정이 있는지 알려 주지 않도록 실패 사유는 하나로 묶는다
  if (!user || !reg || user.status !== "PENDING_CLAIM" || reg.claimedAt) return { error: "code" };
  if (reg.attempts >= CLAIM_MAX_ATTEMPTS || reg.expiresAt < new Date()) return { error: "expired" };
  if (reg.codeHash !== hashClaimCode(user.id, p.data.code)) {
    await db.proxyRegistration.update({ where: { id: reg.id }, data: { attempts: { increment: 1 } } });
    return { error: "code" };
  }

  const passwordHash = await hashPassword(p.data.password);
  const ok = await db.$transaction(async (tx) => {
    const r = await tx.proxyRegistration.updateMany({ where: { id: reg.id, claimedAt: null }, data: { claimedAt: new Date() } });
    if (r.count === 0) return false;
    await tx.user.update({ where: { id: user.id }, data: { passwordHash, status: "ACTIVE", locale: lang } });
    await tx.consent.createMany({
      data: [
        { userId: user.id, kind: "PRIVACY", version: CONSENT_VERSION },
        { userId: user.id, kind: "CROSS_BORDER", version: CONSENT_VERSION },
        { userId: user.id, kind: laborKind(reg.orgId), version: CONSENT_VERSION },
      ],
    });
    return true;
  });
  if (!ok) return { error: "code" };
  await audit(user.id, "WORKER_CLAIMED", `Organization:${reg.orgId}`);
  await notify(await orgMemberIds(reg.orgId), "WORKER_CLAIMED", { title: user.name }, "/org/workers");
  await createSession(user.id);
  redirect(`/${lang}/profile`);
}

/** 후보자: 인가 송출기관에 한국 취업 송출 절차를 위임 */
export async function grantLaborDelegation(_prev: LaborState, formData: FormData): Promise<LaborState> {
  const me = await currentCandidate();
  if (!me) return { error: "forbidden" };
  const orgId = String(formData.get("orgId") ?? "");
  if (formData.get("consent") !== "on") return { error: "consent" };
  const agent = await db.organization.findFirst({ where: { id: orgId, type: "LABOR_AGENT", verifyStatus: "VERIFIED" } });
  if (!agent) return { error: "invalid" };
  if (await hasLaborDelegation(me.user.id, orgId)) return { done: true };
  if ((await workerCount(orgId)) >= limitsOf(agent).workers) return { error: "agentFull" };
  await db.consent.create({ data: { userId: me.user.id, kind: laborKind(orgId), version: CONSENT_VERSION } });
  await audit(me.user.id, "LABOR_DELEGATION_GRANTED", `Organization:${orgId}`);
  await notify(await orgMemberIds(orgId), "LABOR_DELEGATED", { title: me.user.name }, "/org/workers");
  refresh();
  return { done: true };
}

/** 후보자: 송출 위임 철회 — 진행 중인 송출 절차도 멈춘다 */
export async function revokeLaborDelegation(formData: FormData) {
  const me = await currentCandidate();
  if (!me) return;
  const orgId = String(formData.get("orgId") ?? "");
  const r = await db.consent.updateMany({ where: { userId: me.user.id, kind: laborKind(orgId), revokedAt: null }, data: { revokedAt: new Date() } });
  if (r.count === 0) return;
  await db.deployment.updateMany({ where: { agentOrgId: orgId, status: "IN_PROGRESS", application: { candidateId: me.profile.id } }, data: { status: "CANCELLED" } });
  await audit(me.user.id, "LABOR_DELEGATION_REVOKED", `Organization:${orgId}`);
  refresh();
}

/** 송출기관: 위임받은 근로자의 한국 취업 확정 건에 송출 절차를 시작 */
export async function startDeployment(formData: FormData) {
  const me = await currentAgent();
  if (!me) return;
  const applicationId = String(formData.get("applicationId") ?? "");
  const app = await db.application.findUnique({ where: { id: applicationId }, include: { candidate: { select: { userId: true } }, deployment: true } });
  if (!app || !DEPLOYABLE_APP.includes(app.status) || !(await isKrJobApplication(app))) return;
  if (!(await hasLaborDelegation(app.candidate.userId, me.org.id))) return;
  if (app.deployment && app.deployment.status !== "CANCELLED") return;
  const data = { agentOrgId: me.org.id, steps: {}, status: "IN_PROGRESS", note: null };
  await db.deployment.upsert({ where: { applicationId }, create: { applicationId, ...data }, update: data });
  await audit(me.user.id, "DEPLOYMENT_STARTED", `Application:${applicationId}`);
  const job = await db.jobPosting.findUnique({ where: { id: app.oppId }, select: { title: true } });
  const params = { title: job?.title, org: orgNames(me.org), status: "STARTED" };
  await notify([app.candidate.userId], "DEPLOY_UPDATE", params, "/my/applications");
  await notify(await orgMemberIds(app.orgId), "DEPLOY_UPDATE", params, "/org/applications");
  refresh();
}

/** 송출기관: 단계 완료 표시/취소, 메모 */
export async function setDeploymentStep(formData: FormData) {
  const me = await currentAgent();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  const step = String(formData.get("step") ?? "");
  const done = formData.get("done") === "1";
  const dep = await db.deployment.findFirst({ where: { id, agentOrgId: me.org.id, status: { not: "CANCELLED" } }, include: { application: { include: { candidate: { select: { userId: true } } } } } });
  if (!dep || !(await hasLaborDelegation(dep.application.candidate.userId, me.org.id))) return;
  const next = toggleDeploymentStep(dep.steps as Record<string, string>, step, done);
  if (!next) return;
  const r = await db.deployment.updateMany({ where: { id, updatedAt: dep.updatedAt }, data: next });
  if (r.count === 0) return;
  if (done) {
    const job = await db.jobPosting.findUnique({ where: { id: dep.application.oppId }, select: { title: true } });
    const params = { title: job?.title, org: orgNames(me.org), status: step };
    await notify([dep.application.candidate.userId], "DEPLOY_UPDATE", params, "/my/applications");
    await notify(await orgMemberIds(dep.application.orgId), "DEPLOY_UPDATE", params, "/org/applications");
  }
  refresh();
}
