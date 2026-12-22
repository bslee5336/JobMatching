import { describe, expect, it } from "vitest";
import { base32, codeAt, fromBase32, newRecoveryCodes, newSecret, normalizeRecovery, otpauthUri, stepAt, verifyTotp } from "./totp";

describe("TOTP", () => {
  it("matches the RFC 6238 test vectors (SHA-1)", () => {
    const secret = base32(Buffer.from("12345678901234567890"));
    for (const [t, code] of [[59, "287082"], [1111111109, "081804"], [1234567890, "005924"], [20000000000, "353130"]] as const) expect(codeAt(secret, Math.floor(t / 30))).toBe(code);
    expect(fromBase32(secret).toString()).toBe("12345678901234567890");
  });
  it("accepts one step either side, never a used one", () => {
    const s = newSecret();
    const now = 1_800_000_000_000;
    const cur = stepAt(now);
    expect(verifyTotp(s, codeAt(s, cur), null, now)).toBe(cur);
    expect(verifyTotp(s, codeAt(s, cur - 1), null, now)).toBe(cur - 1);
    expect(verifyTotp(s, codeAt(s, cur - 3), null, now)).toBeNull();
    expect(verifyTotp(s, codeAt(s, cur), cur, now)).toBeNull();
    for (const bad of ["", "12345", "abcdef", "1234567"]) expect(verifyTotp(s, bad, null, now)).toBeNull();
  });
  it("makes distinct recovery codes and a valid app link", () => {
    const c = newRecoveryCodes();
    expect(new Set(c).size).toBe(10);
    for (const x of c) expect(x).toMatch(/^[a-z2-9]{5}-[a-z2-9]{5}$/);
    expect(normalizeRecovery(" ABCDE fghij ")).toBe("abcdefghij");
    expect(new URL(otpauthUri("ABC", "a+b@x.com")).searchParams.get("secret")).toBe("ABC");
  });
});

import { imageSize, scrubCv, sniffCv } from "./cv";
import { candidateGuide, nextStep, orgGuide } from "./guide";

describe("scanned resumes", () => {
  it("removes personal lines even when the accents were misread", () => {
    const s = scrubCv("Nguyen Van Am\nNgay sinh 12/03/1998\nDia chi 12 Cau Giay\nHo va ten Nguyen Van An\nSo dien thoai 0912345678\nVan hanh may CNC 3 nam\nMobile developer", "Nguyễn Văn An", true);
    for (const x of ["Nguyen Van", "1998", "Cau Giay", "0912"]) expect(s).not.toContain(x);
    expect(s).toContain("Van hanh may CNC");
    expect(s).toContain("Mobile developer");
  });
  it("reads image sizes from the header only", () => {
    const png = Buffer.alloc(40);
    png.writeUInt32BE(0x89504e47, 0);
    png.writeUInt32BE(1200, 16);
    png.writeUInt32BE(1600, 20);
    expect(imageSize(png)).toEqual({ w: 1200, h: 1600 });
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0x04, 0x38, 0x07, 0x80, 3, 0, 0]);
    expect(imageSize(jpg)).toEqual({ w: 1920, h: 1080 });
    expect(imageSize(Buffer.from("nope, not an image at all"))).toBeNull();
    expect(sniffCv(jpg)).toBe("jpg");
  });
});

it("the guide points at the first unfinished step", () => {
  const c = candidateGuide({ completeness: 80, hasScore: true, aiConsent: false, hasMatches: true, applied: false });
  expect(nextStep(c)?.key).toBe("consent");
  const o = { type: "LABOR_AGENT", missingDocs: false, verified: true, hasProfile: true, postings: 0, published: 0, members: 2 };
  expect(nextStep(orgGuide(o))).toBeNull();
  expect(nextStep(orgGuide({ ...o, type: "COMPANY" }))?.key).toBe("posting");
});
