import { describe, expect, it } from "vitest";
import { MAX_AGE_MS, MIN_FILL_MS, ipKey, makeTicket, readTicket } from "./signupGuard";

const S = "secret-for-test", N = "abcdefgh12345678", T = 1_800_000_000_000;

describe("가입 표", () => {
  const t = makeTicket(S, N, T);
  it("사람이 쓸 만한 시간이 지나야 통과한다", () => {
    expect(readTicket(t, S, T + MIN_FILL_MS - 1)).toEqual({ ok: false, reason: "fast" });
    expect(readTicket(t, S, T + MIN_FILL_MS)).toEqual({ ok: true, nonce: N });
    expect(readTicket(t, S, T + MAX_AGE_MS + 1)).toEqual({ ok: false, reason: "expired" });
  });
  it("고치거나 다른 열쇠로 만든 표는 받지 않는다", () => {
    const [time, , sig] = t.split(".");
    for (const bad of ["", "x", `${(T - 60_000).toString(36)}.${N}.${sig}`, `${time}.zzzzzzzz12345678.${sig}`, `${t}x`, makeTicket("other", N, T)]) expect(readTicket(bad, S, T + 10_000)).toEqual({ ok: false, reason: "forged" });
  });
});

describe("접속 주소", () => {
  it("프록시가 붙인 맨 뒤 값만 믿는다", () => {
    expect(ipKey("1.1.1.1, 203.0.113.9")).toBe("203.0.113.9");
    expect(ipKey("203.0.113.9")).toBe("203.0.113.9");
    expect(ipKey("::ffff:203.0.113.9")).toBe("203.0.113.9");
    expect(ipKey(null)).toBe("local");
  });
  it("IPv6는 같은 /64를 하나로 본다", () => {
    expect(ipKey("2001:db8:1:2:aaaa::1")).toBe(ipKey("2001:0db8:0001:0002:bbbb:cccc:dddd:eeee"));
    expect(ipKey("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(ipKey("2001:db8:1:3::1")).not.toBe(ipKey("2001:db8:1:2::1"));
  });
});
