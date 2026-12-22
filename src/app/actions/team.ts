"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { currentOrgMember } from "@/lib/auth/org";
import { createSession } from "@/lib/auth/session";
import { hashPassword } from "@/lib/auth/password";
import { allow, clientIp } from "@/lib/ratelimit";
import { mailConfigured, sendMail } from "@/lib/notify/mail";
import { notify } from "@/lib/notify";
import { appUrl, hashToken, newToken } from "@/lib/tokens";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { defaultLocale, isLocale } from "@/lib/i18n/config";
import { INVITE_DAYS, MAX_MEMBERS, canRemoveMember } from "@/lib/domain/trust";
import { fill } from "@/lib/format";

// SA-07: 기관 구성원(상담사) 초대·내보내기, 상담 담당자 배정

const CONSENT_VERSION = "2026-12";

export type InviteState = { error?: "forbidden" | "invalid" | "emailTaken" | "limit" | "pending"; ok?: boolean; link?: string; mailed?: boolean } | undefined;

async function owner() {
  const me = await currentOrgMember();
  if (!me) return null;
  const m = await db.orgMember.findUnique({ where: { userId_orgId: { userId: me.user.id, orgId: me.org.id } } });
  return m?.role === "OWNER" ? me : null;
}

const InviteInput = z.object({ name: z.string().trim().min(1).max(100), email: z.string().trim().toLowerCase().email().max(200) });

/** 대표가 구성원을 초대한다. 메일이 설정돼 있으면 링크를 메일로, 아니면 화면에 한 번 보여 준다(직접 전달) */
export async function inviteMember(_prev: InviteState, fd: FormData): Promise<InviteState> {
  const me = await owner();
  if (!me) return { error: "forbidden" };
  const p = InviteInput.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "invalid" };
  const { name, email } = p.data;
  if (await db.user.findUnique({ where: { email }, select: { id: true } })) return { error: "emailTaken" };
  const now = new Date();
  if (await db.orgInvite.findFirst({ where: { orgId: me.org.id, email, acceptedAt: null, expiresAt: { gt: now } } })) return { error: "pending" };
  const [members, pending] = await Promise.all([
    db.orgMember.count({ where: { orgId: me.org.id } }),
    db.orgInvite.count({ where: { orgId: me.org.id, acceptedAt: null, expiresAt: { gt: now } } }),
  ]);
  if (members + pending >= MAX_MEMBERS) return { error: "limit" };

  const token = newToken();
  const invite = await db.orgInvite.create({
    data: { orgId: me.org.id, email, name, tokenHash: hashToken(token), invitedById: me.user.id, expiresAt: new Date(now.getTime() + INVITE_DAYS * 86400_000) },
  });
  await db.auditLog.create({ data: { actorId: me.user.id, action: "MEMBER_INVITED", target: `OrgInvite:${invite.id}` } });
  const lang = isLocale(me.user.locale) ? me.user.locale : defaultLocale;
  const link = `${appUrl()}/${lang}/join?t=${token}`;
  if (mailConfigured()) {
    const d = (await getDictionary(lang)).team;
    try {
      await sendMail(email, fill(d.mailSubject, { org: me.org.nameKo }), fill(d.mailBody, { name, org: me.org.nameKo, link, days: INVITE_DAYS }));
      refresh();
      return { ok: true, mailed: true };
    } catch (e) {
      console.error("[team] invite mail failed", e instanceof Error ? e.message : e);
    }
  }
  refresh();
  return { ok: true, link };
}

export async function revokeInvite(fd: FormData) {
  const me = await owner();
  if (!me) return;
  await db.orgInvite.deleteMany({ where: { id: String(fd.get("id") ?? ""), orgId: me.org.id, acceptedAt: null } });
  refresh();
}

/** 구성원 내보내기: 그 사람의 로그인을 끊고, 맡던 상담은 담당자 없음으로 돌린다 */
export async function removeMember(fd: FormData) {
  const me = await owner();
  if (!me) return;
  const target = await db.orgMember.findFirst({ where: { id: String(fd.get("id") ?? ""), orgId: me.org.id } });
  if (!target || !canRemoveMember({ role: "OWNER", userId: me.user.id }, target)) return;
  await db.$transaction([
    db.orgMember.delete({ where: { id: target.id } }),
    db.agencyEngagement.updateMany({ where: { agencyOrgId: me.org.id, counselorId: target.userId }, data: { counselorId: null } }),
    db.session.deleteMany({ where: { userId: target.userId } }),
  ]);
  await db.auditLog.create({ data: { actorId: me.user.id, action: "MEMBER_REMOVED", target: `User:${target.userId}`, meta: { orgId: me.org.id } } });
  refresh();
}

export type JoinState = { error?: "invalid" | "expired" | "consent" | "emailTaken" | "rate" } | undefined;

const JoinInput = z.object({ t: z.string().min(20).max(100), password: z.string().min(8).max(200), lang: z.string() });

/** 초대 링크로 계정 만들기 */
export async function acceptInvite(_prev: JoinState, fd: FormData): Promise<JoinState> {
  const p = JoinInput.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "invalid" };
  if (fd.get("consentPrivacy") !== "on" || fd.get("consentCrossBorder") !== "on") return { error: "consent" };
  if (!(await allow(`join:ip:${clientIp(await headers())}`, 20, 3600))) return { error: "rate" };
  const lang = isLocale(p.data.lang) ? p.data.lang : defaultLocale;
  const inv = await db.orgInvite.findUnique({ where: { tokenHash: hashToken(p.data.t) }, include: { org: true } });
  if (!inv || inv.acceptedAt) return { error: "invalid" };
  if (inv.expiresAt < new Date()) return { error: "expired" };
  if (await db.user.findUnique({ where: { email: inv.email }, select: { id: true } })) return { error: "emailTaken" };

  const passwordHash = await hashPassword(p.data.password);
  const user = await db.$transaction(async (tx) => {
    const r = await tx.orgInvite.updateMany({ where: { id: inv.id, acceptedAt: null }, data: { acceptedAt: new Date() } });
    if (r.count === 0) return null;
    return tx.user.create({
      data: {
        email: inv.email,
        passwordHash,
        name: inv.name,
        role: "ORG_MEMBER",
        locale: lang,
        consents: { create: [{ kind: "PRIVACY", version: CONSENT_VERSION }, { kind: "CROSS_BORDER", version: CONSENT_VERSION }] },
        memberships: { create: { orgId: inv.orgId, role: "MEMBER" } },
      },
    });
  });
  if (!user) return { error: "invalid" };
  await db.auditLog.create({ data: { actorId: user.id, action: "MEMBER_JOINED", target: `Organization:${inv.orgId}` } });
  const owners = await db.orgMember.findMany({ where: { orgId: inv.orgId, role: "OWNER" }, select: { userId: true } });
  await notify(owners.map((o) => o.userId), "MEMBER_JOINED", { title: inv.name }, "/org/team");
  await createSession(user.id);
  redirect(`/${lang}/dashboard`);
}

/** 상담 담당자 배정: 대표는 누구에게나, 구성원은 담당자가 없는 상담을 자기에게 */
export async function assignCounselor(fd: FormData) {
  const me = await currentOrgMember();
  if (!me || me.org.type !== "STUDY_AGENCY") return;
  const eng = await db.agencyEngagement.findFirst({ where: { id: String(fd.get("id") ?? ""), agencyOrgId: me.org.id }, include: { service: { select: { title: true } } } });
  if (!eng) return;
  const to = String(fd.get("counselorId") ?? "");
  const mine = await db.orgMember.findUnique({ where: { userId_orgId: { userId: me.user.id, orgId: me.org.id } } });
  const isOwner = mine?.role === "OWNER";
  if (!isOwner && !(to === me.user.id && !eng.counselorId)) return;
  if (to && !(await db.orgMember.findUnique({ where: { userId_orgId: { userId: to, orgId: me.org.id } } }))) return;
  if ((eng.counselorId ?? "") === to) return;
  await db.agencyEngagement.update({ where: { id: eng.id }, data: { counselorId: to || null } });
  await db.auditLog.create({ data: { actorId: me.user.id, action: "COUNSELOR_ASSIGNED", target: `AgencyEngagement:${eng.id}`, meta: { from: eng.counselorId, to: to || null } } });
  if (to && to !== me.user.id) await notify([to], "COUNSELOR_ASSIGNED", { title: eng.service.title }, `/messages/eng/${eng.id}`);
  refresh();
}

