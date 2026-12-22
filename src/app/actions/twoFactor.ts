"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, currentSessionId, getCurrentUser } from "@/lib/auth/session";
import { verifyPassword } from "@/lib/auth/password";
import { clearTwoFactor, consumeSecondFactor, countAttempt, currentChallenge, endChallenge, issueRecoveryCodes, openSecret, sealSecret, twoFactorAvailable } from "@/lib/auth/twoFactor";
import { newSecret, verifyTotp } from "@/lib/domain/totp";
import { defaultLocale, isLocale } from "@/lib/i18n/config";
import { notify } from "@/lib/notify";
import { allow } from "@/lib/ratelimit";

export type TwoFactorState = { error?: "forbidden" | "password" | "code" | "rate" | "expired" | "unavailable"; codes?: string[]; ok?: boolean } | undefined;

/** 로그인 2단계: 인증 앱 코드나 복구 코드 */
export async function verifyLogin(_prev: TwoFactorState, fd: FormData): Promise<TwoFactorState> {
  const c = await currentChallenge();
  if (!c) return { error: "expired" };
  if (!(await allow(`2fa:${c.userId}`, 10, 900))) return { error: "rate" };
  if (!(await countAttempt(c.id))) return { error: "expired" };
  const how = await consumeSecondFactor(c.userId, String(fd.get("code") ?? ""));
  if (!how) return { error: "code" };
  await endChallenge(c.id);
  if (how === "RECOVERY") {
    await db.auditLog.create({ data: { actorId: c.userId, action: "RECOVERY_CODE_USED", target: `User:${c.userId}` } });
    await notify([c.userId], "RECOVERY_USED", {}, "/account");
  }
  await createSession(c.userId);
  const l = String(fd.get("lang") ?? "");
  redirect(`/${isLocale(l) ? l : defaultLocale}/dashboard`);
}

async function me() {
  const u = await getCurrentUser();
  return u ? { ...u, ...(await db.user.findUniqueOrThrow({ where: { id: u.id }, select: { passwordHash: true, totpSecret: true, totpEnabledAt: true } })) } : null;
}

/** 설정 시작: 새 비밀값을 만든다 (코드를 확인하기 전까지는 켜지지 않는다) */
export async function beginTwoFactor(_prev: TwoFactorState, fd: FormData): Promise<TwoFactorState> {
  const u = await me();
  if (!u) return { error: "forbidden" };
  if (!twoFactorAvailable()) return { error: "unavailable" };
  if (u.totpEnabledAt) return { error: "forbidden" };
  if (!(await allow(`pw:${u.id}`, 10, 900))) return { error: "rate" };
  if (!(await verifyPassword(String(fd.get("password") ?? ""), u.passwordHash))) return { error: "password" };
  await db.user.update({ where: { id: u.id }, data: { totpSecret: sealSecret(newSecret()), totpLastStep: null } });
  refresh();
  return { ok: true };
}

/** 앱에 뜬 코드를 확인하고 켠다. 다른 기기는 로그아웃하고 복구 코드를 한 번 보여 준다 */
export async function confirmTwoFactor(_prev: TwoFactorState, fd: FormData): Promise<TwoFactorState> {
  const u = await me();
  if (!u) return { error: "forbidden" };
  if (!u.totpSecret || u.totpEnabledAt) return { error: "expired" };
  if (!(await allow(`2fa:${u.id}`, 10, 900))) return { error: "rate" };
  const secret = openSecret(u.totpSecret);
  const step = secret ? verifyTotp(secret, String(fd.get("code") ?? ""), null) : null;
  if (step === null) return { error: "code" };
  const r = await db.user.updateMany({ where: { id: u.id, totpEnabledAt: null, totpSecret: u.totpSecret }, data: { totpEnabledAt: new Date(), totpLastStep: step } });
  if (r.count === 0) return { error: "expired" };
  const codes = await issueRecoveryCodes(u.id);
  await db.session.deleteMany({ where: { userId: u.id, NOT: { id: (await currentSessionId()) ?? "" } } });
  await db.auditLog.create({ data: { actorId: u.id, action: "TWO_FACTOR_ON", target: `User:${u.id}` } });
  await notify([u.id], "TWO_FACTOR_ON", {}, "/account");
  refresh();
  return { codes };
}

export async function cancelTwoFactorSetup() {
  const u = await getCurrentUser();
  if (!u) return;
  await db.user.updateMany({ where: { id: u.id, totpEnabledAt: null }, data: { totpSecret: null } });
  refresh();
}

/** 끄기·복구 코드 새로 받기: 비밀번호와 코드가 모두 필요하다 */
export async function manageTwoFactor(_prev: TwoFactorState, fd: FormData): Promise<TwoFactorState> {
  const u = await me();
  if (!u?.totpEnabledAt) return { error: "forbidden" };
  if (!(await allow(`pw:${u.id}`, 10, 900))) return { error: "rate" };
  if (!(await verifyPassword(String(fd.get("password") ?? ""), u.passwordHash))) return { error: "password" };
  if (!(await consumeSecondFactor(u.id, String(fd.get("code") ?? "")))) return { error: "code" };
  if (fd.get("op") === "codes") {
    const codes = await issueRecoveryCodes(u.id);
    await db.auditLog.create({ data: { actorId: u.id, action: "RECOVERY_CODES_RENEWED", target: `User:${u.id}` } });
    refresh();
    return { codes };
  }
  await db.$transaction([...clearTwoFactor(u.id), db.auditLog.create({ data: { actorId: u.id, action: "TWO_FACTOR_OFF", target: `User:${u.id}` } })]);
  await notify([u.id], "TWO_FACTOR_OFF", {}, "/account");
  refresh();
  return { ok: true };
}

/** 운영자: 휴대폰과 복구 코드를 모두 잃은 회원의 2단계 로그인을 끈다 (본인 확인 방법 필수, 운영자 계정은 불가) */
export async function resetMemberTwoFactor(fd: FormData) {
  const admin = await getCurrentUser();
  if (admin?.role !== "ADMIN") return;
  const note = String(fd.get("note") ?? "").trim().slice(0, 300);
  const u = await db.user.findUnique({ where: { id: String(fd.get("id") ?? "") }, select: { id: true, role: true, totpEnabledAt: true } });
  if (note.length < 2 || !u?.totpEnabledAt || u.role === "ADMIN") return;
  await db.$transaction([...clearTwoFactor(u.id), db.auditLog.create({ data: { actorId: admin.id, action: "TWO_FACTOR_RESET", target: `User:${u.id}`, meta: { note } } })]);
  await notify([u.id], "TWO_FACTOR_OFF", {}, "/account");
  refresh();
}
