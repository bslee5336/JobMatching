import "server-only";
import { db } from "@/lib/db";
import type { OppTypeCode } from "@/lib/domain/catalog";
import { loadOppRow, setOppStatus } from "@/lib/moderation";
import { notify, orgMemberIds } from "@/lib/notify";

// 제재 실행. 권한은 부르는 쪽(서버 액션)이 확인한다 — 직접 호출되지 않도록 "use server" 파일에 두지 않는다.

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
  const u = await db.user.findUnique({ where: { id: userId }, select: { role: true, status: true } });
  // 운영자는 정지할 수 없고, 탈퇴·본인 확인 전 계정의 상태는 건드리지 않는다
  if (!u || u.role === "ADMIN" || u.status !== "ACTIVE") return;
  await db.$transaction([
    db.user.update({ where: { id: userId }, data: { status: "SUSPENDED" } }),
    db.session.deleteMany({ where: { userId } }),
    db.auditLog.create({ data: { actorId, action: "USER_SUSPENDED", target: `User:${userId}`, meta: { note } } }),
  ]);
}

