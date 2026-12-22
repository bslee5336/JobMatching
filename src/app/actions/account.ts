"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { currentCandidate } from "@/lib/auth/org";
import { currentSessionId, deleteSession, getCurrentUser } from "@/lib/auth/session";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { allow, clientIp } from "@/lib/ratelimit";
import { eraseAccount, orgLeaveBlock, startPasswordReset } from "@/lib/account";
import { notify } from "@/lib/notify";
import { appUrl, hashToken, newToken } from "@/lib/tokens";
import { defaultLocale, isLocale } from "@/lib/i18n/config";
import { RESET_ADMIN_LINK_MS } from "@/lib/domain/account";

export type AccountState =
  | { error?: "forbidden" | "invalid" | "current" | "same" | "mismatch" | "rate" | "confirm" | "expired" | "admin" | "orgMembers" | "orgActive" | "orgUnpaid"; ok?: boolean; link?: string }
  | undefined;

const langOf = (fd: FormData) => {
  const l = String(fd.get("lang") ?? "");
  return isLocale(l) ? l : defaultLocale;
};
const password = z.string().min(8).max(200);

async function passwordMatches(userId: string, input: string) {
  const u = await db.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  return !!u && (await verifyPassword(input, u.passwordHash));
}

/** 비밀번호 변경: 지금 비밀번호 확인 → 다른 기기 로그아웃 */
export async function changePassword(_prev: AccountState, fd: FormData): Promise<AccountState> {
  const me = await getCurrentUser();
  if (!me) return { error: "forbidden" };
  const next = password.safeParse(fd.get("password"));
  const current = String(fd.get("current") ?? "");
  if (!next.success) return { error: "invalid" };
  if (next.data !== fd.get("confirm")) return { error: "mismatch" };
  if (!(await allow(`pw:${me.id}`, 10, 900))) return { error: "rate" };
  if (!(await passwordMatches(me.id, current))) return { error: "current" };
  if (next.data === current) return { error: "same" };
  const passwordHash = await hashPassword(next.data);
  const sid = await currentSessionId();
  await db.$transaction([
    db.user.update({ where: { id: me.id }, data: { passwordHash } }),
    db.session.deleteMany({ where: { userId: me.id, NOT: { id: sid ?? "" } } }),
    db.passwordReset.deleteMany({ where: { userId: me.id, usedAt: null } }),
    db.auditLog.create({ data: { actorId: me.id, action: "PASSWORD_CHANGED", target: `User:${me.id}` } }),
  ]);
  await notify([me.id], "PASSWORD_CHANGED", {}, "/account");
  refresh();
  return { ok: true };
}

/** 다른 기기 로그아웃: id가 있으면 그 기기만, 없으면 지금 기기를 뺀 전부 */
export async function endSessions(fd: FormData) {
  const me = await getCurrentUser();
  if (!me) return;
  const sid = await currentSessionId();
  const id = String(fd.get("id") ?? "");
  // 화면에는 세션 id(해시) 앞 16자만 내보낸다
  await db.session.deleteMany({ where: { userId: me.id, AND: [{ NOT: { id: sid ?? "" } }, ...(id ? [{ id: { startsWith: id.slice(0, 16) } }] : [])] } });
  refresh();
}

/** 기관의 후보자 검색·추천에 익명으로 나올지 */
export async function setSearchable(fd: FormData) {
  const me = await currentCandidate();
  if (!me) return;
  const on = fd.get("on") === "1";
  await db.$transaction([
    db.candidateProfile.update({ where: { id: me.profile.id }, data: { searchable: on } }),
    // 끄면 이미 계산된 기관용 추천 목록에서도 바로 뺀다
    ...(on ? [] : [db.match.deleteMany({ where: { candidateId: me.profile.id, direction: "TO_ORG" } })]),
    db.auditLog.create({ data: { actorId: me.user.id, action: on ? "SEARCHABLE_ON" : "SEARCHABLE_OFF", target: `User:${me.user.id}` } }),
  ]);
  refresh();
}

/** 비밀번호 찾기. 계정이 있든 없든 같은 답을 한다 */
export async function requestPasswordReset(_prev: AccountState, fd: FormData): Promise<AccountState> {
  const email = z.string().trim().toLowerCase().email().max(200).safeParse(fd.get("email"));
  if (!email.success) return { error: "invalid" };
  if (!(await allow(`reset:ip:${clientIp(await headers())}`, 10, 3600))) return { error: "rate" };
  // 계정별 제한은 조용히 무시한다 (있는 계정인지 알 수 없게)
  if (await allow(`reset:u:${email.data}`, 3, 3600)) {
    // 처리 시간으로도 알 수 없도록 응답을 보낸 뒤 처리한다
    after(() => startPasswordReset(email.data).catch((e) => console.error("[account] reset", e instanceof Error ? e.message : e)));
  }
  return { ok: true };
}

/** 재설정 링크에서 새 비밀번호 저장: 모든 기기 로그아웃, 남은 링크 무효 */
export async function resetPassword(_prev: AccountState, fd: FormData): Promise<AccountState> {
  const token = String(fd.get("t") ?? "");
  const next = password.safeParse(fd.get("password"));
  if (!next.success) return { error: "invalid" };
  if (next.data !== fd.get("confirm")) return { error: "mismatch" };
  if (!(await allow(`resetuse:ip:${clientIp(await headers())}`, 20, 3600))) return { error: "rate" };
  const row = token.length >= 20 ? await db.passwordReset.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: { select: { id: true, email: true, status: true } } } }) : null;
  if (!row || row.usedAt || row.expiresAt < new Date() || row.user.status !== "ACTIVE") return { error: "expired" };
  const passwordHash = await hashPassword(next.data);
  const done = await db.$transaction(async (tx) => {
    const r = await tx.passwordReset.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
    if (r.count === 0) return false;
    await tx.user.update({ where: { id: row.userId }, data: { passwordHash } });
    await tx.session.deleteMany({ where: { userId: row.userId } });
    await tx.passwordReset.deleteMany({ where: { userId: row.userId, usedAt: null } });
    await tx.rateLimit.deleteMany({ where: { key: `login:u:${row.user.email}` } });
    await tx.auditLog.create({ data: { actorId: row.userId, action: "PASSWORD_RESET", target: `User:${row.userId}`, meta: { via: row.via } } });
    return true;
  });
  if (!done) return { error: "expired" };
  await notify([row.userId], "PASSWORD_CHANGED", {}, "/account");
  return { ok: true };
}

/** 운영자: 본인 확인(전화 등)을 한 뒤 재설정 링크를 만든다. 링크는 화면에 한 번만 보인다 */
export async function issueResetLink(_prev: AccountState, fd: FormData): Promise<AccountState> {
  const me = await getCurrentUser();
  if (me?.role !== "ADMIN") return { error: "forbidden" };
  const note = String(fd.get("note") ?? "").trim().slice(0, 300);
  if (note.length < 2) return { error: "invalid" };
  const row = await db.passwordReset.findUnique({ where: { id: String(fd.get("id") ?? "") }, include: { user: { select: { role: true, status: true, locale: true } } } });
  if (!row || row.via !== "ADMIN" || row.usedAt || row.tokenHash || row.expiresAt < new Date() || row.user.status !== "ACTIVE") return { error: "expired" };
  if (row.user.role === "ADMIN") return { error: "admin" };
  const token = newToken();
  const r = await db.passwordReset.updateMany({ where: { id: row.id, tokenHash: null }, data: { tokenHash: hashToken(token), issuedById: me.id, expiresAt: new Date(Date.now() + RESET_ADMIN_LINK_MS) } });
  if (r.count === 0) return { error: "expired" };
  await db.auditLog.create({ data: { actorId: me.id, action: "RESET_LINK_ISSUED", target: `User:${row.userId}`, meta: { note } } });
  // 본인이 요청하지 않았다면 로그인해 있는 기기에서 알 수 있게 한다
  await notify([row.userId], "RESET_ISSUED", {}, "/account");
  return { ok: true, link: `${appUrl()}/${row.user.locale}/reset?t=${token}` };
}

export async function dismissReset(fd: FormData) {
  const me = await getCurrentUser();
  if (me?.role !== "ADMIN") return;
  const row = await db.passwordReset.findUnique({ where: { id: String(fd.get("id") ?? "") } });
  if (!row || row.via !== "ADMIN" || row.usedAt) return;
  await db.passwordReset.delete({ where: { id: row.id } });
  await db.auditLog.create({ data: { actorId: me.id, action: "RESET_DISMISSED", target: `User:${row.userId}` } });
  refresh();
}

/** 회원 탈퇴 (되돌릴 수 없음): 비밀번호와 확인 체크가 필요하다 */
export async function deleteAccount(_prev: AccountState, fd: FormData): Promise<AccountState> {
  const me = await getCurrentUser();
  if (!me) return { error: "forbidden" };
  if (me.role === "ADMIN") return { error: "admin" };
  if (fd.get("confirm") !== "on") return { error: "confirm" };
  if (!(await allow(`pw:${me.id}`, 10, 900))) return { error: "rate" };
  if (!(await passwordMatches(me.id, String(fd.get("password") ?? "")))) return { error: "current" };
  if (me.role === "ORG_MEMBER") {
    const block = await orgLeaveBlock(me.id);
    if (block) return { error: block };
  }
  await eraseAccount(me);
  await deleteSession();
  redirect(`/${langOf(fd)}/goodbye`);
}
