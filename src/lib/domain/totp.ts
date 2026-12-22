// TOTP (RFC 6238, SHA-1 · 6자리 · 30초) — 인증 앱과 호환. 순수 함수
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const STEP_SEC = 30;

export function base32(buf: Uint8Array) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const b of buf) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return bits > 0 ? out + ALPHABET[(value << (5 - bits)) & 31] : out;
}

export function fromBase32(s: string) {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of s.toUpperCase().replace(/[^A-Z2-7]/g, "")) {
    value = (value << 5) | ALPHABET.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export const newSecret = () => base32(randomBytes(20));
export const stepAt = (now = Date.now()) => Math.floor(now / 1000 / STEP_SEC);

export function codeAt(secret: string, step: number) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", fromBase32(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** 맞으면 그 코드의 시간 칸, 틀리면 null. 앞뒤 한 칸(30초)까지 허용하고, 이미 쓴 칸(lastStep 이하)은 거절한다 */
export function verifyTotp(secret: string, input: string, lastStep: number | null, now = Date.now()): number | null {
  const code = input.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return null;
  const cur = stepAt(now);
  let hit: number | null = null;
  for (const step of [cur - 1, cur, cur + 1]) {
    if (timingSafeEqual(Buffer.from(codeAt(secret, step)), Buffer.from(code)) && step > (lastStep ?? -1)) hit = step;
  }
  return hit;
}

export const otpauthUri = (secret: string, email: string) => `otpauth://totp/${encodeURIComponent("K-Bridge VN")}:${encodeURIComponent(email)}?secret=${secret}&issuer=${encodeURIComponent("K-Bridge VN")}`;

// ───────── 복구 코드 ─────────
export const RECOVERY_COUNT = 10;
/** "k7m2p-9xq4t" 모양 (헷갈리는 글자 제외, 약 49비트) */
export function newRecoveryCodes() {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  const one = () => {
    let s = "";
    while (s.length < 10) {
      const b = randomBytes(1)[0];
      if (b < 248) s += abc[b % 31];
    }
    return `${s.slice(0, 5)}-${s.slice(5)}`;
  };
  return Array.from({ length: RECOVERY_COUNT }, one);
}
export const normalizeRecovery = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
