"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { currentOrgMember, orgRole } from "@/lib/auth/org";
import { verifyPassword } from "@/lib/auth/password";
import { removeDocumentFile } from "@/lib/documents";
import { normalizeWebsite, profileProblem } from "@/lib/domain/orgProfile";
import { locales } from "@/lib/i18n/config";
import { notify } from "@/lib/notify";
import { allow } from "@/lib/ratelimit";

async function owner() {
  const me = await currentOrgMember();
  return me && (await orgRole(me.user.id, me.org.id)) === "OWNER" ? me : null;
}

export type OrgProfileState = { error?: "forbidden" | "invalid" | "website" | "fee" | "discrimination" | "contact"; ok?: boolean } | undefined;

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
  const problem = profileProblem(me.org.type, p.data.description);
  if (problem) return { error: problem };
  await db.organization.update({
    where: { id: me.org.id },
    data: { nameVi: p.data.nameVi || null, nameEn: p.data.nameEn || null, region: p.data.region, website, description: p.data.description || null, descLang: p.data.description ? p.data.descLang : null },
  });
  await db.auditLog.create({ data: { actorId: me.user.id, action: "ORG_PROFILE_SAVED", target: `Organization:${me.org.id}`, meta: { from: { nameVi: me.org.nameVi, nameEn: me.org.nameEn } } } });
  refresh();
  return { ok: true };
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
