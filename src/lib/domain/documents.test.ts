import { describe, expect, it } from "vitest";
import { reviewEffects, safeTitle, sniffDocument, visibleTo } from "./documents";

const bytes = (...b: number[]) => new Uint8Array(b);

describe("sniffDocument", () => {
  it("PDF·PNG·JPEG만 받는다", () => {
    expect(sniffDocument(new TextEncoder().encode("%PDF-1.7\n"))?.mime).toBe("application/pdf");
    expect(sniffDocument(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))?.ext).toBe("png");
    expect(sniffDocument(bytes(0xff, 0xd8, 0xff, 0xe0))?.ext).toBe("jpg");
  });
  it("HTML·SVG·짧은 파일은 거절", () => {
    expect(sniffDocument(new TextEncoder().encode("<html><script>"))).toBeNull();
    expect(sniffDocument(new TextEncoder().encode("<svg xmlns"))).toBeNull();
    expect(sniffDocument(bytes(0xff, 0xd8))).toBeNull();
  });
});

describe("safeTitle", () => {
  it("경로와 제어 문자를 뺀다", () => {
    expect(safeTitle("C:\\fake\\..\\TOPIK 성적표.pdf")).toBe("TOPIK 성적표.pdf");
    expect(safeTitle("../../etc/passwd")).toBe("passwd");
    expect(safeTitle('a\u0000b<c>"d.pdf')).toBe("abcd.pdf");
    expect(safeTitle("")).toBe("document");
    expect(safeTitle("x".repeat(300))).toHaveLength(120);
  });
});

describe("reviewEffects", () => {
  it("어학 성적표는 연결된 성적만 바꾼다", () => {
    expect(reviewEffects("LANG_CERT", "VERIFIED", true)).toEqual({ score: "VERIFIED" });
    expect(reviewEffects("LANG_CERT", "REJECTED", true)).toEqual({ score: "REJECTED" });
    expect(reviewEffects("LANG_CERT", "VERIFIED", false)).toEqual({});
  });
  it("학력·경력 증빙", () => {
    expect(reviewEffects("DIPLOMA", "VERIFIED", false)).toEqual({ edu: true });
    expect(reviewEffects("TRANSCRIPT", "VERIFIED", false)).toEqual({ edu: true });
    expect(reviewEffects("CAREER_CERT", "VERIFIED", false)).toEqual({ exp: true });
    expect(reviewEffects("DIPLOMA", "REJECTED", false)).toEqual({});
    expect(reviewEffects("PASSPORT", "VERIFIED", false)).toEqual({});
  });
});

describe("visibleTo", () => {
  it("일반 기관은 공유 켠 서류만", () => {
    expect(visibleTo("ORG", { shareWithOrgs: false })).toBe(false);
    expect(visibleTo("ORG", { shareWithOrgs: true })).toBe(true);
    expect(visibleTo("LABOR", { shareWithOrgs: false })).toBe(true);
    expect(visibleTo("OWNER", { shareWithOrgs: false })).toBe(true);
  });
});
