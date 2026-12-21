"use server";

import { policy } from "@/lib/rules";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { currentCandidate, currentOrgMember } from "@/lib/auth/org";
import { getCandidateProfile, toCandidateFacts } from "@/lib/candidate";
import { evaluateProgram } from "@/lib/domain/eligibility";
import { pathwayNextStep } from "@/lib/domain/workflow";
import { CONSENT_VERSION } from "@/lib/linkage";
import { notify, orgMemberIds } from "@/lib/notify";

// UN-06 Pathway: 어학당 → 학위과정 연계 패키지

export type PathwayState = { error?: string; done?: boolean; v?: number } | undefined;

const schema = z.object({
  title: z.string().trim().min(2).max(200),
  langProgramId: z.string().min(1),
  degreeProgramId: z.string().min(1),
  minTopik: z.coerce.number().int().min(0).max(6),
  description: z.string().trim().max(3000),
});

/** 대학: 자기 어학 과정과 학위 과정을 묶어 패키지를 만든다 (임시저장 상태로) */
export async function createPathway(_prev: PathwayState, formData: FormData): Promise<PathwayState> {
  const me = await currentOrgMember();
  if (!me || me.org.type !== "UNIVERSITY") return { error: "forbidden" };
  const p = schema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: "invalid" };
  const d = p.data;
  const [lang, degree] = await Promise.all([
    db.universityProgram.findFirst({ where: { id: d.langProgramId, orgId: me.org.id, level: "LANG" } }),
    db.universityProgram.findFirst({ where: { id: d.degreeProgramId, orgId: me.org.id, level: { not: "LANG" } } }),
  ]);
  if (!lang || !degree) return { error: "programs" };
  const pw = await db.pathway.create({ data: { orgId: me.org.id, title: d.title, langProgramId: lang.id, degreeProgramId: degree.id, minTopik: d.minTopik || null, description: d.description } });
  await db.auditLog.create({ data: { actorId: me.user.id, action: "PATHWAY_CREATED", target: `Pathway:${pw.id}` } });
  refresh();
  return { done: true, v: Date.now() };
}

/** 대학: 게시·마감·임시저장. 게시는 인증 기관이고 두 과정이 모두 게시 중일 때만. */
export async function setPathwayStatus(formData: FormData) {
  const me = await currentOrgMember();
  if (!me || me.org.type !== "UNIVERSITY") return;
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!["OPEN", "CLOSED", "DRAFT"].includes(status)) return;
  const pw = await db.pathway.findFirst({ where: { id, orgId: me.org.id } });
  if (!pw) return;
  if (status === "OPEN") {
    if (me.org.verifyStatus !== "VERIFIED") return;
    const open = await db.universityProgram.count({ where: { id: { in: [pw.langProgramId, pw.degreeProgramId] }, status: "OPEN" } });
    if (open !== 2) return;
  }
  await db.pathway.update({ where: { id }, data: { status } });
  refresh();
}

/** 후보자: 어학 단계를 마친 뒤 같은 패키지의 학위과정에 이어서 지원 (진학 TOPIK이 학위과정 TOPIK 요건을 대신함) */
export async function applyPathwayDegree(_prev: PathwayState, formData: FormData): Promise<PathwayState> {
  const me = await currentCandidate();
  if (!me) return { error: "forbidden" };
  const langAppId = String(formData.get("applicationId") ?? "");
  if (formData.get("consentShare") !== "on") return { error: "consent" };
  const langApp = await db.application.findFirst({ where: { id: langAppId, candidateId: me.profile.id, oppType: "UNIV_PROGRAM" }, include: { pathway: true } });
  const pw = langApp?.pathway;
  if (!langApp || !pw || pw.langProgramId !== langApp.oppId) return { error: "invalid" };
  const degree = await db.universityProgram.findFirst({ where: { id: pw.degreeProgramId, status: "OPEN", org: { verifyStatus: "VERIFIED" } } });
  if (!degree) return { error: "closed" };

  const profile = await getCandidateProfile(me.user.id);
  if (!profile) return { error: "forbidden" };
  const facts = toCandidateFacts(profile, me.user.locale);
  const step = pathwayNextStep(pw, langApp.status, facts.topikLevel);
  if (!step.ready) return { error: step.reason === "TOPIK" ? "topik" : "notReady" };
  // 학위과정의 다른 요건(학력·GPA·재정)은 그대로 본다
  const verdict = evaluateProgram(facts, { ...degree, minTopik: pw.minTopik ?? degree.minTopik, minIelts: pw.minTopik ? null : degree.minIelts }, policy());
  if (verdict.status === "INELIGIBLE") return { error: "ineligible" };

  const shareKind = `SHARE_WITH_ORG:${degree.orgId}`;
  try {
    await db.$transaction(async (tx) => {
      if (!(await tx.consent.findFirst({ where: { userId: me.user.id, kind: shareKind, revokedAt: null } }))) {
        await tx.consent.create({ data: { userId: me.user.id, kind: shareKind, version: CONSENT_VERSION } });
      }
      await tx.application.create({
        data: {
          candidateId: me.profile.id,
          oppType: "UNIV_PROGRAM",
          oppId: degree.id,
          orgId: degree.orgId,
          status: "SUBMITTED",
          submittedAt: new Date(),
          pathwayId: pw.id,
          message: String(formData.get("message") ?? "").trim().slice(0, 2000) || null,
          events: { create: { from: "", to: "SUBMITTED", actorId: me.user.id, note: "PATHWAY_PROGRESSION" } },
        },
      });
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { error: "duplicate" };
    throw e;
  }
  await notify(await orgMemberIds(degree.orgId), "APP_NEW", { title: degree.title }, "/org/applications");
  refresh();
  return { done: true };
}
