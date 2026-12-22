"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { currentOrgMember, orgRole } from "@/lib/auth/org";
import { verifyPassword } from "@/lib/auth/password";
import { removeDocumentFile } from "@/lib/documents";
import { adminIds } from "@/lib/billing";
import { getCurrentUser } from "@/lib/auth/session";
import { nameNeedsApproval, normalizeWebsite, profileProblem } from "@/lib/domain/orgProfile";
import { locales } from "@/lib/i18n/config";
import { notify, orgMemberIds } from "@/lib/notify";
import { allow } from "@/lib/ratelimit";

async function owner() {
  const me = await currentOrgMember();
  return me && (await orgRole(me.user.id, me.org.id)) === "OWNER" ? me : null;
}

export type OrgProfileState = { error?: "forbidden" | "invalid" | "website" | "fee" | "discrimination" | "contact"; ok?: boolean; queued?: boolean } | undefined;

const Input = z.object({
  nameVi: z.string().trim().max(200),
  nameEn: z.string().trim().max(200),
  region: z.string().trim().min(1).max(100),
  website: z.string().max(300),
  description: z.string().trim().max(3000),
  descLang: z.enum(locales),
});

/** 공개 프로필 저장. 한국어 기관명·등록번호는 심사한 값이라 여기서 바꾸지 않는다 */
export async function saveOrgProfile(_prev: OrgProfileState, fd: FormData): Promise<OrgProfileState> {
  const me = await owner();
  if (!me) return { error: "forbidden" };
  const p = Input.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "invalid" };
  const website = normalizeWebsite(p.data.website);
  if (website === undefined) return { error: "website" };
  const problem = profileProblem(me.org.type, p.data.nameVi, p.data.nameEn, p.data.region, p.data.description);
  if (problem) return { error: problem };
  const names = { nameVi: p.data.nameVi || null, nameEn: p.data.nameEn || null };
  const changed = names.nameVi !== me.org.nameVi || names.nameEn !== me.org.nameEn;
  const queue = changed && nameNeedsApproval(me.org.verifyStatus);
  const samePending = !!me.org.pendingNameAt && names.nameVi === me.org.pendingNameVi && names.nameEn === me.org.pendingNameEn;
  // 인증된 이름은 운영자가 승인할 때까지 그대로 둔다 (다른 기관 사칭 방지). 원래 이름으로 되돌리면 요청을 거둔다
  const nameData = !queue
    ? { ...names, pendingNameVi: null, pendingNameEn: null, pendingNameAt: null }
    : samePending
      ? {}
      : { pendingNameVi: names.nameVi, pendingNameEn: names.nameEn, pendingNameAt: new Date() };
  // 저장하는 사이 심사 상태가 바뀌었으면(승인 직후 등) 이름 규칙이 달라지므로 다시 저장하게 한다
  const r = await db.organization.updateMany({
    where: { id: me.org.id, verifyStatus: me.org.verifyStatus },
    data: { ...nameData, region: p.data.region, website, description: p.data.description || null, descLang: p.data.description ? p.data.descLang : null },
  });
  if (r.count === 0) return { error: "invalid" };
  await db.auditLog.create({ data: { actorId: me.user.id, action: "ORG_PROFILE_SAVED", target: `Organization:${me.org.id}`, meta: { from: { nameVi: me.org.nameVi, nameEn: me.org.nameEn }, to: names, queued: queue } } });
  if (queue && !samePending) await notify(await adminIds(), "ORG_NAME_QUEUE", { title: me.org.nameKo }, "/admin/orgs?status=DOCS");
  refresh();
  return { ok: true, queued: queue };
}

/** 운영자: 인증된 기관의 이름 변경 승인·거절 (거절은 사유 필수) */
export async function decideOrgName(fd: FormData) {
  const admin = await getCurrentUser();
  if (admin?.role !== "ADMIN") return;
  const approve = fd.get("decision") === "APPROVE";
  const note = String(fd.get("note") ?? "").trim().slice(0, 500);
  if (!approve && (fd.get("decision") !== "REJECT" || !note)) return;
  const org = await db.organization.findUnique({ where: { id: String(fd.get("id") ?? "") } });
  // 운영자가 화면에서 본 바로 그 요청만 처리한다 (보는 사이 이름을 바꿔치기하지 못하게)
  if (!org?.pendingNameAt || org.pendingNameAt.toISOString() !== fd.get("at")) return;
  const r = await db.organization.updateMany({
    where: { id: org.id, pendingNameAt: org.pendingNameAt },
    data: { ...(approve ? { nameVi: org.pendingNameVi, nameEn: org.pendingNameEn } : {}), pendingNameVi: null, pendingNameEn: null, pendingNameAt: null },
  });
  if (r.count > 0) {
    await db.auditLog.create({
      data: { actorId: admin.id, action: approve ? "ORG_NAME_APPROVED" : "ORG_NAME_REJECTED", target: `Organization:${org.id}`, meta: { from: { nameVi: org.nameVi, nameEn: org.nameEn }, to: { nameVi: org.pendingNameVi, nameEn: org.pendingNameEn }, ...(note ? { note } : {}) } },
    });
    await notify(await orgMemberIds(org.id), approve ? "ORG_NAME_APPROVED" : "ORG_NAME_REJECTED", { note }, "/org/profile");
  }
  refresh();
}

export async function removeLogo() {
  const me = await owner();
  if (!me?.org.logoFile) return;
  await db.organization.update({ where: { id: me.org.id }, data: { logoFile: null } });
  await removeDocumentFile(me.org.logoFile);
  refresh();
}

export type TransferState = { error?: "forbidden" | "invalid" | "password" | "rate"; ok?: boolean } | undefined;

/** 대표 권한 넘기기: 받는 사람은 같은 기관의 구성원, 넘긴 사람은 구성원이 된다 */
export async function transferOwnership(_prev: TransferState, fd: FormData): Promise<TransferState> {
  const me = await owner();
  if (!me) return { error: "forbidden" };
  if (!(await allow(`pw:${me.user.id}`, 10, 900))) return { error: "rate" };
  const u = await db.user.findUniqueOrThrow({ where: { id: me.user.id }, select: { passwordHash: true } });
  if (!(await verifyPassword(String(fd.get("password") ?? ""), u.passwordHash))) return { error: "password" };
  const to = await db.orgMember.findFirst({ where: { id: String(fd.get("memberId") ?? ""), orgId: me.org.id, role: "MEMBER", user: { status: "ACTIVE" } }, include: { user: { select: { name: true } } } });
  if (!to) return { error: "invalid" };
  const ok = await db.$transaction(async (tx) => {
    // 동시에 두 번 넘겨 대표가 둘이 되지 않게 먼저 내려놓은 쪽만 진행한다
    const down = await tx.orgMember.updateMany({ where: { orgId: me.org.id, userId: me.user.id, role: "OWNER" }, data: { role: "MEMBER" } });
    if (down.count === 0) return false;
    const up = await tx.orgMember.updateMany({ where: { id: to.id, orgId: me.org.id }, data: { role: "OWNER" } });
    if (up.count === 0) throw new Error("transfer target left");
    await tx.auditLog.create({ data: { actorId: me.user.id, action: "OWNER_TRANSFERRED", target: `Organization:${me.org.id}`, meta: { to: to.userId } } });
    return true;
  });
  if (!ok) return { error: "forbidden" };
  await notify([to.userId], "OWNER_RECEIVED", { title: me.org.nameKo }, "/org/team");
  refresh();
  return { ok: true };
}
