import "server-only";
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { newRecoveryCodes, normalizeRecovery, verifyTotp } from "@/lib/domain/totp";

// 2단계 로그인 (Phase 12)

const COOKIE = "kb_2fa";
const CHALLENGE_MS = 10 * 60_000;
const MAX_ATTEMPTS = 5;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export const twoFactorAvailable = () => (process.env.SESSION_SECRET ?? "").length >= 16;
/** 운영자는 2단계 로그인을 켜야 운영 화면을 쓸 수 있다 (테스트·비상용으로만 ADMIN_2FA=optional) */
export const adminMustEnroll = () => process.env.ADMIN_2FA !== "optional" && twoFactorAvailable();

function key() {
  if (!twoFactorAvailable()) throw new Error("SESSION_SECRET is not set");
  return Buffer.from(hkdfSync("sha256", process.env.SESSION_SECRET!, "", "kbridge-totp-v1", 32));
}

export function sealSecret(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}

export function openSecret(sealed: string): string | null {
  try {
    const b = Buffer.from(sealed, "base64");
    const d = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

const recoveryHash = (userId: string, code: string) => sha(`${userId}:${normalizeRecovery(code)}`);

/** 새 복구 코드로 바꾸고 원문을 돌려준다 (화면에 한 번만 보여 준다) */
export async function issueRecoveryCodes(userId: string) {
  const codes = newRecoveryCodes();
  await db.$transaction([db.recoveryCode.deleteMany({ where: { userId } }), db.recoveryCode.createMany({ data: codes.map((c) => ({ userId, codeHash: recoveryHash(userId, c) })) })]);
  return codes;
}

/** 인증 앱 코드 또는 복구 코드를 확인하고 바로 쓴 것으로 표시한다 */
export async function consumeSecondFactor(userId: string, input: string): Promise<"TOTP" | "RECOVERY" | null> {
  const u = await db.user.findUnique({ where: { id: userId }, select: { totpSecret: true, totpEnabledAt: true, totpLastStep: true } });
  if (!u?.totpSecret || !u.totpEnabledAt) return null;
  const secret = openSecret(u.totpSecret);
  const step = secret ? verifyTotp(secret, input, u.totpLastStep) : null;
  if (step !== null) {
    // 같은 코드가 동시에 두 번 들어와도 한 번만 통과한다
    const r = await db.user.updateMany({ where: { id: userId, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] }, data: { totpLastStep: step } });
    return r.count > 0 ? "TOTP" : null;
  }
  if (normalizeRecovery(input).length !== 10) return null;
  const r = await db.recoveryCode.updateMany({ where: { userId, codeHash: recoveryHash(userId, input), usedAt: null }, data: { usedAt: new Date() } });
  return r.count > 0 ? "RECOVERY" : null;
}

export const clearTwoFactor = (userId: string) => [
  db.user.update({ where: { id: userId }, data: { totpSecret: null, totpEnabledAt: null, totpLastStep: null } }),
  db.recoveryCode.deleteMany({ where: { userId } }),
  db.loginChallenge.deleteMany({ where: { userId } }),
];

// ───────── 로그인 중간 단계 ─────────

export async function startChallenge(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + CHALLENGE_MS);
  await db.loginChallenge.create({ data: { id: sha(token), userId, expiresAt } });
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", expires: expiresAt });
}

export async function currentChallenge() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const c = await db.loginChallenge.findUnique({ where: { id: sha(token) }, include: { user: { select: { id: true, status: true } } } });
  return c && c.expiresAt > new Date() && c.attempts < MAX_ATTEMPTS && c.user.status === "ACTIVE" ? c : null;
}

/** 시도 횟수를 먼저 올리고 확인한다 (동시에 여러 번 보내도 5번까지만) */
export async function countAttempt(id: string) {
  return (await db.loginChallenge.updateMany({ where: { id, attempts: { lt: MAX_ATTEMPTS } }, data: { attempts: { increment: 1 } } })).count > 0;
}

export async function endChallenge(id: string) {
  await db.loginChallenge.deleteMany({ where: { id } });
  (await cookies()).delete(COOKIE);
}
