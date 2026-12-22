"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { currentCandidate, currentOrgMember, orgRole } from "@/lib/auth/org";
import { getCandidateProfile, toCandidateFacts } from "@/lib/candidate";
import { evaluate, getOpportunity } from "@/lib/opportunities";
import { oppKindOf } from "@/lib/org-opportunities";
import { INVITES_PER_DAY, INVITE_VALID_DAYS, RECOMMENDATIONS, searchSideOf } from "@/lib/domain/hiring";
import { isMinor } from "@/lib/domain/trust";
import { OPP_SLUG } from "@/lib/domain/catalog";
import { allow } from "@/lib/ratelimit";
import { notify, orgMemberIds } from "@/lib/notify";
import { orgNames } from "@/lib/notify/text";

// 채용 관리 (CO-05): 기관 내부 메모·평가. 후보자에게는 보이지 않는다.

/** 우리 기관이 볼 수 있는 지원·상담인지 */
async function ownThread(kind: string, id: string, orgId: string) {
  if (kind === "app") return !!(await db.application.findFirst({ where: { id, orgId, status: { not: "PENDING_STUDENT" } }, select: { id: true } }));
  if (kind === "eng") return !!(await db.agencyEngagement.findFirst({ where: { id, agencyOrgId: orgId }, select: { id: true } }));
  return false;
}

export async function addNote(fd: FormData) {
  const me = await currentOrgMember();
  if (!me) return;
  const kind = String(fd.get("kind") ?? "");
  const id = String(fd.get("id") ?? "");
  const body = String(fd.get("body") ?? "").trim().slice(0, 1000);
  if (!body || !(await ownThread(kind, id, me.org.id))) return;
  await db.applicantNote.create({ data: { orgId: me.org.id, authorId: me.user.id, body, ...(kind === "app" ? { applicationId: id } : { engagementId: id }) } });
  refresh();
}

/** 쓴 사람이나 대표가 지운다 */
export async function deleteNote(fd: FormData) {
  const me = await currentOrgMember();
  if (!me) return;
  const owner = (await orgRole(me.user.id, me.org.id)) === "OWNER";
  await db.applicantNote.deleteMany({ where: { id: String(fd.get("id") ?? ""), orgId: me.org.id, ...(owner ? {} : { authorId: me.user.id }) } });
  refresh();
}

const point = z.coerce.number().int().min(1).max(5);
const Evaluation = z.object({ id: z.string().min(1), skill: point, communication: point, fit: point, recommendation: z.enum(RECOMMENDATIONS) });

/** 지원자 평가 저장 (사람마다 1건, 다시 저장하면 고친다) */
export async function saveEvaluation(fd: FormData) {
  const me = await currentOrgMember();
  if (!me) return;
  const p = Evaluation.safeParse(Object.fromEntries(fd));
  if (!p.success || !(await ownThread("app", p.data.id, me.org.id))) return;
  const { id, ...v } = p.data;
  await db.applicantEvaluation.upsert({
    where: { applicationId_authorId: { applicationId: id, authorId: me.user.id } },
    create: { orgId: me.org.id, applicationId: id, authorId: me.user.id, ...v },
    update: v,
  });
  refresh();
}

// ───────── 지원 제안 (CO-04) ─────────

export type InviteCandidateState = { error?: "forbidden" | "invalid" | "ineligible" | "applied" | "invited" | "rate"; ok?: boolean } | undefined;

/** 익명 후보자에게 우리 공고·과정 지원을 제안한다. 후보자가 동의하고 지원해야 이름이 보인다 */
export async function inviteCandidate(_prev: InviteCandidateState, fd: FormData): Promise<InviteCandidateState> {
  const me = await currentOrgMember();
  if (!me || me.org.verifyStatus !== "VERIFIED" || !searchSideOf(me.org.type)) return { error: "forbidden" };
  const kind = oppKindOf(me.org.type);
  const oppId = String(fd.get("oppId") ?? "");
  const candidateId = String(fd.get("candidateId") ?? "");
  const message = String(fd.get("message") ?? "").trim().slice(0, 1000) || null;
  const opp = kind && oppId ? await getOpportunity(kind, oppId, true) : null;
  if (!kind || !opp || opp.data.org.id !== me.org.id) return { error: "invalid" };

  const c = await db.candidateProfile.findFirst({ where: { id: candidateId, searchable: true, user: { status: "ACTIVE" } }, select: { userId: true, birthDate: true, user: { select: { locale: true } } } });
  const profile = c && !isMinor(c.birthDate) ? await getCandidateProfile(c.userId) : null;
  if (!c || !profile) return { error: "invalid" };
  if (await db.application.findUnique({ where: { candidateId_oppType_oppId: { candidateId, oppType: kind, oppId } }, select: { id: true } })) return { error: "applied" };
  if (await db.invitation.findUnique({ where: { candidateId_oppType_oppId: { candidateId, oppType: kind, oppId } }, select: { id: true } })) return { error: "invited" };
  if (evaluate(toCandidateFacts(profile, c.user.locale), opp).status === "INELIGIBLE") return { error: "ineligible" };
  if (!(await allow(`invite:${me.org.id}`, INVITES_PER_DAY, 86400))) return { error: "rate" };
  try {
    await db.invitation.create({ data: { orgId: me.org.id, candidateId, oppType: kind, oppId, message, createdById: me.user.id, expiresAt: new Date(Date.now() + INVITE_VALID_DAYS * 86400_000) } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { error: "invited" };
    throw e;
  }
  await notify([c.userId], "INVITE_NEW", { title: opp.data.title, org: orgNames(me.org) }, `/opportunities/${OPP_SLUG[kind]}/${oppId}`);
  refresh();
  return { ok: true };
}

/** 후보자: 제안 거절 (이름은 끝까지 공개되지 않는다) */
export async function declineInvitation(fd: FormData) {
  const me = await currentCandidate();
  if (!me) return;
  const inv = await db.invitation.findFirst({ where: { id: String(fd.get("id") ?? ""), candidateId: me.profile.id } });
  if (!inv) return;
  const r = await db.invitation.updateMany({ where: { id: inv.id, status: "PENDING" }, data: { status: "DECLINED", respondedAt: new Date() } });
  if (r.count === 0) return;
  const opp = await getOpportunity(inv.oppType, inv.oppId, false);
  await notify(await orgMemberIds(inv.orgId), "INVITE_DECLINED", { title: opp?.data.title ?? "" }, "/org/candidates");
  refresh();
}
