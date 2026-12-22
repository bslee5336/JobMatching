"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { allow } from "@/lib/ratelimit";
import { adminIds } from "@/lib/billing";
import { notify, orgMemberIds } from "@/lib/notify";
import { isThreadKind, loadThread } from "@/lib/messages";
import { loadOppRow, setOppStatus } from "@/lib/moderation";
import { actionsFor, REPORT_ACTIONS, REPORT_REASONS, REPORT_TARGETS, type ReportAction } from "@/lib/domain/moderation";
import { OPP_SLUG, type OppTypeCode } from "@/lib/domain/catalog";

// AD-05 신고 접수·처리와 제재 (게시물 내리기, 기관 정지, 사용자 정지, 경고). 처리마다 감사 기록.

export type ReportState = { ok?: boolean; error?: string; v: number } | undefined;

const ReportInput = z.object({
  targetType: z.enum(REPORT_TARGETS),
  targetId: z.string().min(1).max(80),
  reason: z.enum(REPORT_REASONS),
  detail: z.string().trim().max(2000).default(""),
});

export async function submitReport(_prev: ReportState, formData: FormData): Promise<ReportState> {
  const v = Date.now();
  const me = await getCurrentUser();
  if (!me) return { error: "login", v };
  const p = ReportInput.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: "invalid", v };
  if (!(await allow(`report:${me.id}`, 10, 86400))) return { error: "rate", v };
  const { targetType, targetId, reason, detail } = p.data;

  // 대상 확인 + 제재 대상 기관·사용자
  let orgId: string | null = null;
  let userId: string | null = null;
  let title = "";
  if (targetType === "ORG") {
    const o = await db.organization.findUnique({ where: { id: targetId }, select: { id: true, nameKo: true } });
    if (!o) return { error: "invalid", v };
    orgId = o.id;
    title = o.nameKo;
  } else if (targetType === "REVIEW") {
    // 유학원 후기: 쓴 학생이 제재 대상 (유학원은 자기 후기를 신고할 수 있다)
    const rv = await db.agencyReview.findUnique({ where: { id: targetId }, include: { candidate: { select: { userId: true } }, agency: { select: { nameKo: true } } } });
    if (!rv || rv.hidden) return { error: "invalid", v };
    userId = rv.candidate.userId;
    title = rv.agency.nameKo;
  } else if (targetType === "THREAD") {
    const [kind, id] = targetId.split(":");
    if (!kind || !id || !isThreadKind(kind)) return { error: "invalid", v };
    const t = await loadThread(kind, id, me);
    if (!t) return { error: "invalid", v };
    if (t.side === "CANDIDATE") orgId = t.org.id;
    else userId = t.candidateUserId;
    title = t.title;
  } else {
    const r = await loadOppRow(targetType as OppTypeCode, targetId);
    if (!r) return { error: "invalid", v };
    orgId = r.orgId;
    title = r.title;
  }
  if (orgId && (await db.orgMember.findFirst({ where: { orgId, userId: me.id }, select: { id: true } }))) return { error: "self", v };
  if (userId === me.id) return { error: "self", v };

  // 같은 사람이 같은 대상을 다시 신고하면 내용만 갱신 (처리된 신고는 다시 연다)
  const existing = await db.report.findUnique({ where: { reporterId_targetType_targetId: { reporterId: me.id, targetType, targetId } } });
  await db.report.upsert({
    where: { reporterId_targetType_targetId: { reporterId: me.id, targetType, targetId } },
    create: { reporterId: me.id, targetType, targetId, orgId, userId, reason, detail },
    update: { reason, detail, status: "OPEN", orgId, userId, action: null, resolution: null, handledAt: null, handledById: null },
  });
  if (!existing || existing.status !== "OPEN") await notify(await adminIds(), "REPORT_NEW", { title, status: reason }, "/admin/reports");
  return { ok: true, v };
}

async function adminUser() {
  const me = await getCurrentUser();
  return me?.role === "ADMIN" ? me : null;
}

/** 신고 처리: 조치를 고르고 사유를 남긴다. 같은 대상의 다른 열린 신고도 함께 닫는다 */
export async function handleReport(formData: FormData) {
  const me = await adminUser();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  const action = String(formData.get("action") ?? "") as ReportAction;
  const note = String(formData.get("note") ?? "").trim().slice(0, 1000);
  if (!REPORT_ACTIONS.includes(action)) return;
  const r = await db.report.findUnique({ where: { id } });
  if (!r || !actionsFor(r).includes(action)) return;
  if (action !== "NONE" && note.length < 2) return; // 조치에는 사유가 필요 (받는 쪽에 보인다)

  if (action === "HIDE_OPP") await removeOpportunity(r.targetType as OppTypeCode, r.targetId, note, me.id);
  else if (action === "HIDE_REVIEW") {
    const rv = await db.agencyReview.update({ where: { id: r.targetId }, data: { hidden: true, hiddenReason: note }, include: { candidate: { select: { userId: true } } } });
    await notify([rv.candidate.userId], "REVIEW_HIDDEN", { note }, "/my/applications");
  }
  else if (action === "SUSPEND_ORG" && r.orgId) await suspendOrg(r.orgId, note, me.id);
  else if (action === "SUSPEND_USER" && r.userId) await suspendUser(r.userId, note, me.id);
  else if (action === "WARN") {
    const to = r.orgId ? await orgMemberIds(r.orgId) : r.userId ? [r.userId] : [];
    await notify(to, "SANCTION_WARN", { note }, "/dashboard");
  }
  const status = action === "NONE" ? "DISMISSED" : "ACTIONED";
  const closed = await db.report.updateMany({
    where: { targetType: r.targetType, targetId: r.targetId, status: "OPEN" },
    data: { status, action, resolution: note || null, handledById: me.id, handledAt: new Date() },
  });
  await db.auditLog.create({ data: { actorId: me.id, action: `REPORT_${status}`, target: `${r.targetType}:${r.targetId}`, meta: { action, note, reports: closed.count } } });
  // 신고한 사람들에게 처리 결과 (조치 내용은 알리지 않고 처리됐다는 것만)
  const reporters = await db.report.findMany({ where: { targetType: r.targetType, targetId: r.targetId, handledAt: { not: null }, status }, select: { reporterId: true } });
  await notify(reporters.map((x) => x.reporterId), "REPORT_DONE", {}, "/notifications");
  refresh();
}

export async function removeOpportunity(kind: OppTypeCode, id: string, note: string, actorId: string) {
  const r = await loadOppRow(kind, id);
  if (!r) return;
  await setOppStatus(kind, id, "REMOVED");
  await db.moderationReview.upsert({
    where: { oppType_oppId: { oppType: kind, oppId: id } },
    create: { oppType: kind, oppId: id, orgId: r.orgId, textHash: "-", risk: "HIGH", flags: [], status: "REMOVED", note, reviewedById: actorId, reviewedAt: new Date() },
    update: { status: "REMOVED", note, reviewedById: actorId, reviewedAt: new Date() },
  });
  await db.auditLog.create({ data: { actorId, action: "OPP_REMOVED", target: `${kind}:${id}`, meta: { note } } });
  await notify(await orgMemberIds(r.orgId), "MOD_REMOVED", { title: r.title, note }, "/org/opportunities");
}

export async function suspendOrg(orgId: string, note: string, actorId: string) {
  await db.organization.update({ where: { id: orgId }, data: { verifyStatus: "SUSPENDED", suspendReason: note, reviewedAt: new Date(), reviewedById: actorId } });
  await db.auditLog.create({ data: { actorId, action: "ORG_SUSPENDED", target: `Organization:${orgId}`, meta: { note } } });
  await notify(await orgMemberIds(orgId), "SANCTION_ORG", { note }, "/dashboard");
}

export async function suspendUser(userId: string, note: string, actorId: string) {
  const u = await db.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (!u || u.role === "ADMIN") return;
  await db.$transaction([
    db.user.update({ where: { id: userId }, data: { status: "SUSPENDED" } }),
    db.session.deleteMany({ where: { userId } }),
    db.auditLog.create({ data: { actorId, action: "USER_SUSPENDED", target: `User:${userId}`, meta: { note } } }),
  ]);
}

/** 제재 풀기 (기관: VERIFIED로 복구, 사용자: ACTIVE) */
export async function liftSanction(formData: FormData) {
  const me = await adminUser();
  if (!me) return;
  const kind = String(formData.get("kind") ?? "");
  const id = String(formData.get("id") ?? "");
  if (kind === "ORG") {
    const r = await db.organization.updateMany({ where: { id, verifyStatus: "SUSPENDED" }, data: { verifyStatus: "VERIFIED", suspendReason: null } });
    if (r.count === 0) return;
    await notify(await orgMemberIds(id), "SANCTION_LIFTED", {}, "/dashboard");
  } else if (kind === "USER") {
    const r = await db.user.updateMany({ where: { id, status: "SUSPENDED" }, data: { status: "ACTIVE" } });
    if (r.count === 0) return;
  } else return;
  await db.auditLog.create({ data: { actorId: me.id, action: `${kind}_REINSTATED`, target: `${kind}:${id}` } });
  refresh();
}

/** 심사 큐 결정: 승인(공개) 또는 내리기 */
export async function decideModeration(formData: FormData) {
  const me = await adminUser();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 1000);
  const m = await db.moderationReview.findUnique({ where: { id } });
  if (!m || m.status === "REMOVED") return;
  const kind = m.oppType as OppTypeCode;
  if (decision === "APPROVE") {
    await db.moderationReview.update({ where: { id }, data: { status: "APPROVED", note: note || null, reviewedById: me.id, reviewedAt: new Date() } });
    const row = await loadOppRow(kind, m.oppId);
    // 보류 중이던 글은 공개 (기관이 그 사이 내렸으면 그대로 둔다)
    if (row && (await setOppStatus(kind, m.oppId, "OPEN", ["REVIEW"]))) await notify(await orgMemberIds(m.orgId), "MOD_APPROVED", { title: row.title }, `/opportunities/${OPP_SLUG[kind]}/${m.oppId}`);
    await db.auditLog.create({ data: { actorId: me.id, action: "MOD_APPROVED", target: `${kind}:${m.oppId}`, meta: { note } } });
  } else if (decision === "REMOVE") {
    if (note.length < 2) return;
    await removeOpportunity(kind, m.oppId, note, me.id);
  } else return;
  refresh();
}
