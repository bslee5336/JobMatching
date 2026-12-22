import "server-only";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "./guards";
import { getCurrentUser } from "./session";

/** 현재 사용자가 속한 기관 (Phase 1: 사용자당 기관 1곳) */
export async function getMyOrg(userId: string) {
  const m = await db.orgMember.findFirst({ where: { userId }, include: { org: true }, orderBy: { createdAt: "asc" } });
  return m?.org ?? null;
}

export async function requireOrg(lang: string) {
  const user = await requireUser(lang);
  if (user.role !== "ORG_MEMBER") redirect(`/${lang}/dashboard`);
  const org = await getMyOrg(user.id);
  if (!org) redirect(`/${lang}/dashboard`);
  return { user, org };
}

export async function requireCandidate(lang: string) {
  const user = await requireUser(lang);
  if (user.role !== "CANDIDATE") redirect(`/${lang}/dashboard`);
  return user;
}

/** 서버 액션용: 리다이렉트 대신 null을 돌려준다 */
export async function currentOrgMember() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ORG_MEMBER") return null;
  const org = await getMyOrg(user.id);
  return org ? { user, org } : null;
}

export async function currentCandidate() {
  const user = await getCurrentUser();
  if (!user || user.role !== "CANDIDATE") return null;
  const profile = await db.candidateProfile.findUnique({ where: { userId: user.id } });
  return profile ? { user, profile } : null;
}

/** 기관 안 역할 (OWNER | MEMBER) */
export async function orgRole(userId: string, orgId: string) {
  return (await db.orgMember.findUnique({ where: { userId_orgId: { userId, orgId } }, select: { role: true } }))?.role ?? null;
}
