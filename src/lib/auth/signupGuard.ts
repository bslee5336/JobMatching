import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { adminIds } from "@/lib/billing";
import { makeTicket, readTicket } from "@/lib/domain/signupGuard";
import { notify } from "@/lib/notify";
import { allow } from "@/lib/ratelimit";
import { bump } from "@/lib/traffic";

// 자동 가입 차단. 외부 캡차 없이 ① 숨은 칸 ② 한 번만 쓰는 시간 표 ③ 접속 주소별 횟수로 막는다.
// 학교·설명회처럼 한 인터넷을 함께 쓰는 곳에서 여럿이 가입할 수 있게 주소별 횟수는 넉넉하게 둔다.
const HOUR = 3600;
const LIMITS = { tries: 120, accountsHour: 40, accountsDay: 100, orgsHour: 5 } as const;
/** 한 시간에 이만큼 가입하면 운영자에게 알린다 (막지는 않는다: 막으면 공격자가 가입을 멈출 수 있다) */
const SPIKE = 50;

const devSecret = randomBytes(32).toString("hex");
const secret = () => process.env.SESSION_SECRET || devSecret;

export const newTicket = () => makeTicket(secret(), randomBytes(12).toString("base64url"), Date.now());

export type GuardError = "blocked" | "again" | "signupRate";

const block = async (why: string, error: GuardError) => {
  await bump([`blocked:signup:${why}`]);
  return { error };
};

/** 가입 요청을 받자마자: 입력값을 보기 전에 자동 프로그램을 거른다 */
export async function checkSignup(fd: FormData, ip: string): Promise<{ error: GuardError } | { nonce: string }> {
  if (!(await allow(`signup:try:${ip}`, LIMITS.tries, HOUR))) return block("rate", "signupRate");
  if (String(fd.get("website") ?? "") !== "") return block("trap", "blocked");
  const t = readTicket(String(fd.get("ticket") ?? ""), secret(), Date.now());
  return t.ok ? { nonce: t.nonce } : block(t.reason, "again");
}

/** 계정을 만들기 직전: 표를 쓰고 접속 주소별 가입 수를 센다 */
export async function claimSignup(nonce: string, ip: string, isOrg: boolean): Promise<{ error: GuardError } | null> {
  if (!(await allow(`signup:used:${nonce}`, 1, 24 * HOUR))) return block("reused", "again");
  if (isOrg && !(await allow(`signup:org:${ip}`, LIMITS.orgsHour, HOUR))) return block("rate", "signupRate");
  if (!(await allow(`signup:hour:${ip}`, LIMITS.accountsHour, HOUR)) || !(await allow(`signup:day:${ip}`, LIMITS.accountsDay, 24 * HOUR))) return block("rate", "signupRate");
  return null;
}

/** 가입이 갑자기 몰리면 운영자에게 알린다 (6시간에 한 번) */
export async function watchSpike(now = new Date()) {
  const n = await db.user.count({ where: { createdAt: { gte: new Date(now.getTime() - HOUR * 1000) } } });
  if (n >= SPIKE && (await allow("signup:spike", 1, 6 * HOUR))) await notify(await adminIds(), "SIGNUP_SPIKE", { n }, "/admin/users");
}
