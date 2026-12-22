"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { currentCandidate, currentOrgMember } from "@/lib/auth/org";
import { getCandidateProfile, toCandidateFacts } from "@/lib/candidate";
import { activePartnerUniversities, CONSENT_VERSION, delegationKind, hasDelegation, proxyVerdict } from "@/lib/linkage";
import { notify, orgMemberIds } from "@/lib/notify";
import { guardianBlocks } from "@/lib/guardian";
import { orgNames } from "@/lib/notify/text";
import { DELEGABLE_ENG, nextOfferStatuses, nextPartnershipStatuses, OFFERABLE_STAGES, offerConditionMet } from "@/lib/domain/workflow";

// Phase 3 F5: 유학원–대학 제휴, 학생 위임, 대행 지원(학생 확인 후 제출), 조건부 입학 제안

export type LinkState = { error?: string; done?: boolean } | undefined;

const audit = (actorId: string, action: string, target: string, meta?: object) => db.auditLog.create({ data: { actorId, action, target, meta } });

// ───────── 제휴 ─────────

/** 유학원 → 대학 제휴 요청 (끝났거나 거절된 제휴는 다시 요청) */
export async function requestPartnership(formData: FormData) {
  const me = await currentOrgMember();
  if (!me || me.org.type !== "STUDY_AGENCY" || me.org.verifyStatus !== "VERIFIED") return;
  const universityOrgId = String(formData.get("universityOrgId") ?? "");
  const univ = await db.organization.findFirst({ where: { id: universityOrgId, type: "UNIVERSITY", verifyStatus: "VERIFIED" } });
  if (!univ) return;
  const existing = await db.agencyPartnership.findUnique({ where: { agencyOrgId_universityOrgId: { agencyOrgId: me.org.id, universityOrgId } } });
  if (existing && !nextPartnershipStatuses(existing.status, "AGENCY").includes("REQUESTED")) return;
  const p = existing
    ? await db.agencyPartnership.update({ where: { id: existing.id }, data: { status: "REQUESTED", since: null } })
    : await db.agencyPartnership.create({ data: { agencyOrgId: me.org.id, universityOrgId } });
  await audit(me.user.id, "PARTNER_REQUESTED", `AgencyPartnership:${p.id}`);
  await notify(await orgMemberIds(universityOrgId), "PARTNER_REQUEST", { org: orgNames(me.org) }, "/org/partners");
  refresh();
}

/** 제휴 상태 변경: 대학은 승인·거절·종료, 유학원은 요청 취소·종료 */
export async function setPartnership(formData: FormData) {
  const me = await currentOrgMember();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  const to = String(formData.get("to") ?? "");
  const p = await db.agencyPartnership.findUnique({ where: { id }, include: { agency: true, university: true } });
  if (!p) return;
  const side = p.agencyOrgId === me.org.id ? "AGENCY" : p.universityOrgId === me.org.id ? "UNIVERSITY" : null;
  if (!side || to === "REQUESTED" || !nextPartnershipStatuses(p.status, side).includes(to)) return;
  const r = await db.agencyPartnership.updateMany({ where: { id, status: p.status }, data: { status: to, since: to === "ACTIVE" ? new Date() : p.since } });
  if (r.count === 0) return;
  await audit(me.user.id, `PARTNER_${to}`, `AgencyPartnership:${id}`, { from: p.status });
  const other = side === "AGENCY" ? p.university : p.agency;
  const kind = to === "ACTIVE" ? "PARTNER_ACTIVE" : to === "DECLINED" ? "PARTNER_DECLINED" : "PARTNER_ENDED";
  await notify(await orgMemberIds(other.id), kind, { org: orgNames(side === "AGENCY" ? p.agency : p.university) }, "/org/partners");
  refresh();
}

// ───────── 학생 위임 동의 ─────────

/** 학생이 상담 중인 유학원에 대학 지원 대행을 위임하거나 철회한다 */
export async function setDelegation(formData: FormData) {
  const me = await currentCandidate();
  if (!me) return;
  const engagementId = String(formData.get("engagementId") ?? "");
  const grant = formData.get("grant") === "1";
  const eng = await db.agencyEngagement.findFirst({ where: { id: engagementId, candidateId: me.profile.id }, include: { service: { select: { title: true } } } });
  if (!eng) return;
  const kind = delegationKind(eng.agencyOrgId);
  if (grant) {
    if (!DELEGABLE_ENG.includes(eng.status) || (await hasDelegation(me.user.id, eng.agencyOrgId))) return;
    await db.consent.create({ data: { userId: me.user.id, kind, version: CONSENT_VERSION } });
    await audit(me.user.id, "DELEGATION_GRANTED", `Organization:${eng.agencyOrgId}`);
    await notify(await orgMemberIds(eng.agencyOrgId), "DELEGATION_GRANTED", { title: eng.service.title }, "/org/students");
  } else {
    await db.consent.updateMany({ where: { userId: me.user.id, kind, revokedAt: null }, data: { revokedAt: new Date() } });
    // 위임을 철회하면 학생 확인 전 대행 초안도 함께 취소한다
    const pending = await db.application.findMany({ where: { candidateId: me.profile.id, submittedByAgencyId: eng.agencyOrgId, status: "PENDING_STUDENT" } });
    for (const a of pending) {
      await db.application.update({ where: { id: a.id }, data: { status: "WITHDRAWN" } });
      await db.applicationEvent.create({ data: { applicationId: a.id, from: a.status, to: "WITHDRAWN", actorId: me.user.id, note: "DELEGATION_REVOKED" } });
    }
    await audit(me.user.id, "DELEGATION_REVOKED", `Organization:${eng.agencyOrgId}`);
  }
  refresh();
}

// ───────── 대행 지원 ─────────

/** 유학원이 위임받은 학생의 대학 과정 지원서를 만든다. 학생이 확인해야 대학에 제출된다. */
export async function createProxyApplication(_prev: LinkState, formData: FormData): Promise<LinkState> {
  const me = await currentOrgMember();
  if (!me || me.org.type !== "STUDY_AGENCY" || me.org.verifyStatus !== "VERIFIED") return { error: "forbidden" };
  const engagementId = String(formData.get("engagementId") ?? "");
  const programId = String(formData.get("programId") ?? "");
  const message = String(formData.get("message") ?? "").trim().slice(0, 2000) || null;

  const eng = await db.agencyEngagement.findFirst({
    where: { id: engagementId, agencyOrgId: me.org.id, status: { in: DELEGABLE_ENG } },
    include: { candidate: { select: { id: true, userId: true, user: { select: { locale: true } } } } },
  });
  if (!eng) return { error: "forbidden" };
  const program = await db.universityProgram.findFirst({ where: { id: programId, status: "OPEN", org: { verifyStatus: "VERIFIED" } } });
  if (!program) return { error: "invalid" };

  const profile = await getCandidateProfile(eng.candidate.userId);
  if (!profile) return { error: "invalid" };
  const delegated = await hasDelegation(eng.candidate.userId, me.org.id);
  const verdict = proxyVerdict(toCandidateFacts(profile, eng.candidate.user.locale), program, await activePartnerUniversities(me.org.id), delegated);
  if (verdict.status === "INELIGIBLE") return { error: "ineligible" };

  try {
    await db.application.create({
      data: {
        candidateId: eng.candidate.id,
        oppType: "UNIV_PROGRAM",
        oppId: program.id,
        orgId: program.orgId,
        message,
        status: "PENDING_STUDENT",
        submittedByAgencyId: me.org.id,
        events: { create: { from: "", to: "PENDING_STUDENT", actorId: me.user.id } },
      },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { error: "duplicate" };
    throw e;
  }
  await notify([eng.candidate.userId], "PROXY_PENDING", { title: program.title, org: orgNames(me.org) }, "/my/applications");
  refresh();
  return { done: true };
}

/** 학생이 대행 지원서를 확인해 제출하거나 거절한다 */
export async function confirmProxyApplication(_prev: LinkState, formData: FormData): Promise<LinkState> {
  const me = await currentCandidate();
  if (!me) return { error: "forbidden" };
  const id = String(formData.get("id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const app = await db.application.findFirst({ where: { id, candidateId: me.profile.id, status: "PENDING_STUDENT" } });
  if (!app || !app.submittedByAgencyId) return { error: "invalid" };
  const program = await db.universityProgram.findUnique({ where: { id: app.oppId } });
  const agencyOrgId = app.submittedByAgencyId;
  const agencyMembers = await orgMemberIds(agencyOrgId);

  if (decision === "decline") {
    const r = await db.application.updateMany({ where: { id, status: "PENDING_STUDENT" }, data: { status: "WITHDRAWN" } });
    if (r.count) {
      await db.applicationEvent.create({ data: { applicationId: id, from: "PENDING_STUDENT", to: "WITHDRAWN", actorId: me.user.id, note: "STUDENT_DECLINED" } });
      await notify(agencyMembers, "PROXY_DECLINED", { title: program?.title }, "/org/students");
    }
    refresh();
    return { done: true };
  }

  if (decision !== "confirm" || !program) return { error: "invalid" };
  if (formData.get("consentShare") !== "on") return { error: "consent" };
  // 제출 직전에 다시 판정: 위임 철회·제휴 종료·과정 마감이면 제출할 수 없다
  const profile = await getCandidateProfile(me.user.id);
  if (!profile || program.status !== "OPEN") return { error: "ineligible" };
  if (await guardianBlocks(profile, "UNIV_PROGRAM")) return { error: "guardian" };
  const verdict = proxyVerdict(toCandidateFacts(profile, me.user.locale), program, await activePartnerUniversities(agencyOrgId), await hasDelegation(me.user.id, agencyOrgId));
  if (verdict.status === "INELIGIBLE") return { error: "ineligible" };

  const shareKind = `SHARE_WITH_ORG:${program.orgId}`;
  const now = new Date();
  const ok = await db.$transaction(async (tx) => {
    const r = await tx.application.updateMany({ where: { id, status: "PENDING_STUDENT" }, data: { status: "SUBMITTED", studentConfirmedAt: now, submittedAt: now } });
    if (r.count === 0) return false;
    if (!(await tx.consent.findFirst({ where: { userId: me.user.id, kind: shareKind, revokedAt: null } }))) {
      await tx.consent.create({ data: { userId: me.user.id, kind: shareKind, version: CONSENT_VERSION } });
    }
    await tx.applicationEvent.create({ data: { applicationId: id, from: "PENDING_STUDENT", to: "SUBMITTED", actorId: me.user.id, note: "STUDENT_CONFIRMED" } });
    return true;
  });
  if (ok) {
    await notify(agencyMembers, "PROXY_CONFIRMED", { title: program.title }, "/org/students");
    await notify(await orgMemberIds(program.orgId), "APP_NEW", { title: program.title }, "/org/applications");
  }
  refresh();
  return { done: true };
}

/** 유학원이 학생 확인 전 대행 지원서를 취소한다 */
export async function withdrawProxyApplication(formData: FormData) {
  const me = await currentOrgMember();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  const r = await db.application.updateMany({ where: { id, submittedByAgencyId: me.org.id, status: "PENDING_STUDENT" }, data: { status: "WITHDRAWN" } });
  if (r.count) await db.applicationEvent.create({ data: { applicationId: id, from: "PENDING_STUDENT", to: "WITHDRAWN", actorId: me.user.id, note: "AGENCY_CANCELLED" } });
  refresh();
}

// ───────── 조건부 입학 제안 ─────────

const offerSchema = z.object({
  minTopik: z.coerce.number().int().min(0).max(6),
  minIelts: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((v) => v === null || (Number.isFinite(v) && v >= 0 && v <= 9)),
  scholarshipPct: z.coerce.number().int().min(0).max(100),
  deadline: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : new Date(`${v}T23:59:59Z`)))
    .refine((v) => v === null || (!Number.isNaN(v.getTime()) && v.getTime() > Date.now())),
  note: z.string().trim().max(1000),
});

/** 대학이 지원자에게 조건부 입학을 제안한다 (지원 → OFFERED) */
export async function createOffer(_prev: LinkState, formData: FormData): Promise<LinkState> {
  const me = await currentOrgMember();
  if (!me || me.org.type !== "UNIVERSITY") return { error: "forbidden" };
  const applicationId = String(formData.get("applicationId") ?? "");
  const p = offerSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: "invalid" };
  const d = p.data;
  if (d.minTopik === 0 && d.minIelts === null) return { error: "condition" };

  const app = await db.application.findFirst({
    where: { id: applicationId, orgId: me.org.id, oppType: "UNIV_PROGRAM", status: { in: OFFERABLE_STAGES } },
    include: { offer: true, candidate: { select: { userId: true } } },
  });
  if (!app) return { error: "invalid" };
  if (app.offer && !["WITHDRAWN", "DECLINED"].includes(app.offer.status)) return { error: "duplicate" };
  const program = await db.universityProgram.findUnique({ where: { id: app.oppId }, select: { title: true } });

  const data = { minTopik: d.minTopik || null, minIelts: d.minIelts, scholarshipPct: d.scholarshipPct || null, deadline: d.deadline, note: d.note || null, status: "OPEN", createdById: me.user.id };
  const ok = await db.$transaction(async (tx) => {
    const r = await tx.application.updateMany({ where: { id: app.id, status: app.status }, data: { status: "OFFERED" } });
    if (r.count === 0) return false;
    await tx.conditionalOffer.upsert({ where: { applicationId: app.id }, create: { applicationId: app.id, ...data }, update: data });
    await tx.applicationEvent.create({ data: { applicationId: app.id, from: app.status, to: "OFFERED", actorId: me.user.id, note: "CONDITIONAL_OFFER" } });
    return true;
  });
  if (!ok) return { error: "invalid" };
  const params = { title: program?.title, org: orgNames(me.org) };
  await notify([app.candidate.userId], "OFFER_NEW", params, "/my/applications");
  if (app.submittedByAgencyId) await notify(await orgMemberIds(app.submittedByAgencyId), "OFFER_NEW", params, "/org/students");
  refresh();
  return { done: true };
}

/** 학생: 조건부 제안 수락(조건 충족 대기) 또는 거절(지원 취소) */
export async function respondOffer(formData: FormData) {
  const me = await currentCandidate();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  const to = String(formData.get("to") ?? "");
  const offer = await db.conditionalOffer.findFirst({ where: { id, application: { candidateId: me.profile.id } }, include: { application: true } });
  if (!offer || !nextOfferStatuses(offer.status, "CANDIDATE").includes(to)) return;
  const r = await db.conditionalOffer.updateMany({ where: { id, status: offer.status }, data: { status: to } });
  if (r.count === 0) return;
  const app = offer.application;
  if (to === "DECLINED" && app.status === "OFFERED") {
    await db.application.update({ where: { id: app.id }, data: { status: "WITHDRAWN" } });
    await db.applicationEvent.create({ data: { applicationId: app.id, from: "OFFERED", to: "WITHDRAWN", actorId: me.user.id, note: "OFFER_DECLINED" } });
  }
  const program = await db.universityProgram.findUnique({ where: { id: app.oppId }, select: { title: true } });
  await notify(await orgMemberIds(app.orgId), to === "ACCEPTED" ? "OFFER_ACCEPTED" : "OFFER_DECLINED", { title: program?.title }, "/org/applications");
  refresh();
}

/** 대학: 조건 충족 확인(→ 지원 ACCEPTED) 또는 제안 철회(→ 지원 REJECTED) */
export async function settleOffer(formData: FormData) {
  const me = await currentOrgMember();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  const to = String(formData.get("to") ?? "");
  const offer = await db.conditionalOffer.findFirst({
    where: { id, application: { orgId: me.org.id } },
    include: { application: { include: { candidate: { select: { userId: true, user: { select: { locale: true } } } } } } },
  });
  if (!offer || !nextOfferStatuses(offer.status, "ORG").includes(to)) return;
  const app = offer.application;
  if (to === "MET") {
    // 충족 여부는 서버가 후보자 성적으로 확인한다
    const profile = await getCandidateProfile(app.candidate.userId);
    if (!profile || !offerConditionMet(offer, toCandidateFacts(profile, app.candidate.user.locale))) return;
  }
  const appTo = to === "MET" ? "ACCEPTED" : "REJECTED";
  const ok = await db.$transaction(async (tx) => {
    const r = await tx.conditionalOffer.updateMany({ where: { id, status: offer.status }, data: { status: to } });
    if (r.count === 0) return false;
    const a = await tx.application.updateMany({ where: { id: app.id, status: "OFFERED" }, data: { status: appTo } });
    if (a.count) await tx.applicationEvent.create({ data: { applicationId: app.id, from: "OFFERED", to: appTo, actorId: me.user.id, note: to === "MET" ? "CONDITION_MET" : "OFFER_WITHDRAWN" } });
    return true;
  });
  if (!ok) return;
  const program = await db.universityProgram.findUnique({ where: { id: app.oppId }, select: { title: true } });
  const kind = to === "MET" ? "OFFER_MET" : "OFFER_WITHDRAWN";
  await notify([app.candidate.userId], kind, { title: program?.title, org: orgNames(me.org) }, "/my/applications");
  if (app.submittedByAgencyId) await notify(await orgMemberIds(app.submittedByAgencyId), kind, { title: program?.title, org: orgNames(me.org) }, "/org/students");
  refresh();
}
