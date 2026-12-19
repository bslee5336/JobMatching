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

export type ApplyState = { error?: "forbidden" | "invalid" | "consent" | "ineligible" | "duplicate"; done?: boolean } | undefined;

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

  // 규칙 엔진의 HARD 조건은 서버에서 다시 확인한다
  const profile = await getCandidateProfile(me.user.id);
  if (!profile) return { error: "forbidden" };
  const verdict = evaluate(toCandidateFacts(profile, me.user.locale), opp);
  if (verdict.status === "INELIGIBLE") return { error: "ineligible" };

  const orgId = opp.data.org.id;
  const consentKind = `SHARE_WITH_ORG:${orgId}`;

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
            status: "SUBMITTED",
            submittedAt: new Date(),
            events: { create: { from: "", to: "SUBMITTED", actorId: me.user.id } },
          },
        });
      }
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { error: "duplicate" };
    throw e;
  }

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

  const app = await db.application.findUnique({ where: { id }, include: { candidate: { select: { userId: true } } } });
  if (!app) return;

  let actor: Actor | null = null;
  if (user.role === "CANDIDATE" && app.candidate.userId === user.id) actor = "CANDIDATE";
  if (user.role === "ORG_MEMBER" && (await getMyOrg(user.id))?.id === app.orgId) actor = "ORG";
  if (!actor) return;

  const opp = await getOpportunity(app.oppType, app.oppId, false);
  const visa = opp ? needsVisa(opp) : app.oppType === "UNIV_PROGRAM";
  if (!canTransitionApplication(app.status, to, actor, visa)) return;

  // 동시 변경 방지: 읽은 상태 그대로일 때만 갱신
  const updated = await db.application.updateMany({ where: { id, status: app.status }, data: { status: to } });
  if (updated.count === 0) return;
  await db.applicationEvent.create({ data: { applicationId: id, from: app.status, to, actorId: user.id, note } });
  refresh();
}

/** 유학원 상담 상태 변경 */
export async function transitionEngagement(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) return;
  const id = String(formData.get("id") ?? "");
  const to = String(formData.get("to") ?? "");

  const eng = await db.agencyEngagement.findUnique({ where: { id }, include: { candidate: { select: { userId: true } } } });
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
  await db.auditLog.create({
    data: { actorId: user.id, action: `ENGAGEMENT_${to}`, target: `AgencyEngagement:${id}`, meta: { from: eng.status } },
  });
  refresh();
}
