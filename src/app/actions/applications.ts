"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { currentCandidate } from "@/lib/auth/org";
import { getCurrentUser } from "@/lib/auth/session";
import { getMyOrg } from "@/lib/auth/org";
import { getCandidateProfile, toCandidateFacts } from "@/lib/candidate";
import { evaluate, getOpportunity, needsVisa } from "@/lib/opportunities";
import { isOneOf, OPP_TYPES } from "@/lib/domain/catalog";
import { canTransitionApplication, canTransitionEngagement, type Actor } from "@/lib/domain/workflow";
import { notify, orgMemberIds } from "@/lib/notify";
import { chargeApplication, chargeEngagement } from "@/lib/billing";
import { guardianBlocks } from "@/lib/guardian";

export type ApplyState = { error?: "forbidden" | "invalid" | "consent" | "ineligible" | "duplicate" | "guardian"; done?: boolean } | undefined;

const CONSENT_VERSION = "2026-12";

/** 지원(JOB, UNIV_PROGRAM) 또는 유학원 상담 신청(AGENCY_SERVICE) */
export async function applyToOpportunity(_prev: ApplyState, formData: FormData): Promise<ApplyState> {
  const me = await currentCandidate();
  if (!me) return { error: "forbidden" };
  const type = String(formData.get("type") ?? "");
  const id = String(formData.get("id") ?? "");
  const message = String(formData.get("message") ?? "").trim().slice(0, 2000) || null;
  if (!isOneOf(OPP_TYPES, type) || !id) return { error: "invalid" };
  if (formData.get("consentShare") !== "on") return { error: "consent" };

  const opp = await getOpportunity(type, id, true);
  if (!opp) return { error: "invalid" };
  // Pathway 패키지로 지원: 패키지가 게시 중이고 이 과정이 어학 단계여야 한다
  const pathwayRaw = String(formData.get("pathwayId") ?? "");
  const pathway = pathwayRaw && type === "UNIV_PROGRAM" ? await db.pathway.findFirst({ where: { id: pathwayRaw, status: "OPEN", langProgramId: id } }) : null;
  if (pathwayRaw && !pathway) return { error: "invalid" };

  // 규칙 엔진의 HARD 조건은 서버에서 다시 확인한다
  const profile = await getCandidateProfile(me.user.id);
  if (!profile) return { error: "forbidden" };
  const verdict = evaluate(toCandidateFacts(profile, me.user.locale), opp);
  if (verdict.status === "INELIGIBLE") return { error: "ineligible" };
  // 만 18세 미만: 보호자 동의 후에만 대학 지원·유학원 상담 (CA-10)
  if (await guardianBlocks(profile, type)) return { error: "guardian" };

  const orgId = opp.data.org.id;
  const consentKind = `SHARE_WITH_ORG:${orgId}`;
  // 기관의 제안을 받고 지원하면(CO-04) 이미 서로 관심이 있으므로 검토 단계에서 시작한다 → 바로 메시지 가능
  const invite =
    opp.type === "AGENCY_SERVICE" ? null : await db.invitation.findFirst({ where: { candidateId: profile.id, oppType: opp.type, oppId: id, status: "PENDING", expiresAt: { gt: new Date() } }, select: { id: true } });
  const startAt = invite ? "SCREENING" : "SUBMITTED";

  try {
    await db.$transaction(async (tx) => {
      const active = await tx.consent.findFirst({ where: { userId: me.user.id, kind: consentKind, revokedAt: null } });
      const consent = active ?? (await tx.consent.create({ data: { userId: me.user.id, kind: consentKind, version: CONSENT_VERSION } }));

      if (opp.type === "AGENCY_SERVICE") {
        await tx.agencyEngagement.create({
          data: { candidateId: profile.id, agencyOrgId: orgId, serviceId: id, message, consentId: consent.id },
        });
      } else {
        await tx.application.create({
          data: {
            candidateId: profile.id,
            oppType: opp.type,
            oppId: id,
            orgId,
            message,
            status: startAt,
            submittedAt: new Date(),
            pathwayId: pathway?.id ?? null,
            events: { create: { from: "", to: startAt, actorId: me.user.id, note: invite ? "INVITED" : pathway ? "PATHWAY" : null } },
          },
        });
        if (invite) await tx.invitation.update({ where: { id: invite.id }, data: { status: "ACCEPTED", respondedAt: new Date() } });
      }
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { error: "duplicate" };
    throw e;
  }

  const title = opp.data.title;
  await notify(await orgMemberIds(orgId), opp.type === "AGENCY_SERVICE" ? "ENG_NEW" : "APP_NEW", { title }, "/org/applications");
  refresh();
  return { done: true };
}

/** 지원 상태 변경. 후보자 본인 또는 해당 기관 구성원만, 상태 머신이 허용하는 전이만. */
export async function transitionApplication(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) return;
  const id = String(formData.get("id") ?? "");
  const to = String(formData.get("to") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 500) || null;

  const app = await db.application.findUnique({ where: { id }, include: { candidate: { select: { userId: true } }, offer: true } });
  if (!app) return;

  let actor: Actor | null = null;
  if (user.role === "CANDIDATE" && app.candidate.userId === user.id) actor = "CANDIDATE";
  if (user.role === "ORG_MEMBER") {
    const myOrgId = (await getMyOrg(user.id))?.id;
    if (myOrgId === app.orgId) actor = "ORG";
    else if (myOrgId && myOrgId === app.submittedByAgencyId) actor = "AGENCY";
  }
  if (!actor) return;
  // 학생 확인(대행 지원)·조건부 제안 수락은 전용 액션으로만 한다
  if (app.status === "PENDING_STUDENT" && to === "SUBMITTED") return;
  if (to === "ACCEPTED" && app.offer && app.offer.status !== "MET") return;

  const opp = await getOpportunity(app.oppType, app.oppId, false);
  const visa = opp ? needsVisa(opp) : app.oppType === "UNIV_PROGRAM";
  if (!canTransitionApplication(app.status, to, actor, visa)) return;

  // 동시 변경 방지: 읽은 상태 그대로일 때만 갱신
  const updated = await db.application.updateMany({ where: { id, status: app.status }, data: { status: to } });
  if (updated.count === 0) return;
  await db.applicationEvent.create({ data: { applicationId: id, from: app.status, to, actorId: user.id, note } });
  await chargeApplication(app, to);
  // 지원이 끝나면 열린 조건부 제안도 닫는다
  if (app.offer && ["OPEN", "ACCEPTED"].includes(app.offer.status) && ["REJECTED", "WITHDRAWN"].includes(to)) {
    await db.conditionalOffer.update({ where: { id: app.offer.id }, data: { status: to === "REJECTED" ? "WITHDRAWN" : "DECLINED" } });
  }

  const title = opp?.data.title;
  if (actor === "CANDIDATE") {
    await notify(await orgMemberIds(app.orgId), "APP_STATUS", { title, status: to }, "/org/applications");
  } else {
    await notify([app.candidate.userId], "APP_STATUS", { title, status: to }, "/my/applications");
  }
  if (app.submittedByAgencyId && actor !== "AGENCY") {
    await notify(await orgMemberIds(app.submittedByAgencyId), "APP_STATUS", { title, status: to }, "/org/students");
  }
  // 송출 파트너가 있으면 한국 취업 진행도 알린다
  if (app.oppType === "JOB") {
    const agents = await db.consent.findMany({ where: { userId: app.candidate.userId, kind: { startsWith: "LABOR_DELEGATION:" }, revokedAt: null }, select: { kind: true } });
    for (const c of agents) await notify(await orgMemberIds(c.kind.slice("LABOR_DELEGATION:".length)), "APP_STATUS", { title, status: to }, "/org/workers");
  }
  // 학위과정 등록 완료 → 졸업 후 한국 취업(D-10·E-7) 연결 안내
  if (to === "COMPLETED" && opp?.type === "UNIV_PROGRAM" && opp.data.level !== "LANG") {
    await notify([app.candidate.userId], "GRAD_JOBS", { title }, "/opportunities?tab=jobs&visa=grad");
  }
  // Pathway 어학 단계 등록 완료 → 학위 단계 진학 안내
  if (to === "COMPLETED" && app.pathwayId && opp?.type === "UNIV_PROGRAM" && opp.data.level === "LANG") {
    await notify([app.candidate.userId], "PATHWAY_NEXT", { title }, "/my/applications");
  }
  refresh();
}

/** 유학원 상담 상태 변경 */
export async function transitionEngagement(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) return;
  const id = String(formData.get("id") ?? "");
  const to = String(formData.get("to") ?? "");

  const eng = await db.agencyEngagement.findUnique({ where: { id }, include: { candidate: { select: { userId: true } }, service: { select: { title: true } } } });
  if (!eng) return;

  let actor: Actor | null = null;
  if (user.role === "CANDIDATE" && eng.candidate.userId === user.id) actor = "CANDIDATE";
  if (user.role === "ORG_MEMBER" && (await getMyOrg(user.id))?.id === eng.agencyOrgId) actor = "ORG";
  if (!actor || !canTransitionEngagement(eng.status, to, actor)) return;

  const updated = await db.agencyEngagement.updateMany({
    where: { id, status: eng.status },
    data: { status: to, ...(actor === "ORG" && to === "ACCEPTED" ? { counselorId: user.id } : {}) },
  });
  if (updated.count === 0) return;
  await chargeEngagement(eng, to);
  await db.auditLog.create({
    data: { actorId: user.id, action: `ENGAGEMENT_${to}`, target: `AgencyEngagement:${id}`, meta: { from: eng.status } },
  });
  const params = { title: eng.service.title, status: to };
  if (actor === "ORG") await notify([eng.candidate.userId], "ENG_STATUS", params, "/my/applications");
  else await notify(await orgMemberIds(eng.agencyOrgId), "ENG_STATUS", params, "/org/applications");
  refresh();
}
