import { createHmac, timingSafeEqual } from "node:crypto";

// 자동 가입 차단 — 순수 함수. 화면을 연 때를 서명해 폼에 넣고, 제출할 때 사람이 쓸 만한 시간이 지났는지 본다

/** 사람이 이보다 빨리 가입 화면을 다 채울 수는 없다 */
export const MIN_FILL_MS = 3_000;
/** 가입 화면을 열어 둘 수 있는 시간. 한 번 쓴 표 기록은 하루 뒤 지워지므로 그보다 짧아야 한다 */
export const MAX_AGE_MS = 12 * 3600_000;

const sign = (body: string, secret: string) => createHmac("sha256", secret).update(`signup:${body}`).digest("base64url");

export function makeTicket(secret: string, nonce: string, now: number) {
  const body = `${now.toString(36)}.${nonce}`;
  return `${body}.${sign(body, secret)}`;
}

export function readTicket(ticket: string, secret: string, now: number): { ok: true; nonce: string } | { ok: false; reason: "forged" | "fast" | "expired" } {
  const m = ticket.match(/^([0-9a-z]{1,12})\.([\w-]{8,64})\.([\w-]{43})$/);
  if (!m) return { ok: false, reason: "forged" };
  const want = Buffer.from(sign(`${m[1]}.${m[2]}`, secret));
  if (!timingSafeEqual(Buffer.from(m[3]), want)) return { ok: false, reason: "forged" };
  const age = now - parseInt(m[1], 36);
  if (age < MIN_FILL_MS) return { ok: false, reason: "fast" };
  if (age > MAX_AGE_MS) return { ok: false, reason: "expired" };
  return { ok: true, nonce: m[2] };
}

/**
 * 요청 제한에 쓸 접속 주소. 앞단 프록시(nginx)는 실제 주소를 X-Forwarded-For의 맨 뒤에 붙이므로 맨 뒤만 믿는다.
 * 앞쪽 값과 X-Real-IP는 접속한 쪽이 마음대로 적을 수 있다. IPv6는 한 사람이 /64를 통째로 쓰므로 앞 네 묶음만 본다.
 */
export function ipKey(forwardedFor: string | null): string {
  const ip = (forwardedFor?.split(",").at(-1) ?? "").trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, "").slice(0, 64);
  if (!ip) return "local";
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.split("::");
  const a = head ? head.split(":") : [];
  const b = tail ? tail.split(":") : [];
  const full = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  return full.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}
