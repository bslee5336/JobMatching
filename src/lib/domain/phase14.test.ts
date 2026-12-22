import { describe, expect, it } from "vitest";
import { GUIDES, GUIDE_WHO } from "@/content/guides";
import { safePath } from "./feedback";

describe("의견: 보던 화면", () => {
  it("비밀값과 바깥 주소를 남기지 않는다", () => {
    expect(safePath("/ko/reset?t=abc")).toBe("/ko/reset");
    expect(safePath("/vi/opportunities/jobs/cm123#x")).toBe("/vi/opportunities/jobs/cm123");
    for (const p of ["https://a.b/ko", "//evil.test", "/api/x", "/ko/<script>", "", `/ko/${"a".repeat(300)}`]) expect(safePath(p)).toBeNull();
  });
});

describe("사용 설명서", () => {
  it("세 언어의 단계 수와 연결 화면이 같다", () => {
    const shape = (l: keyof typeof GUIDES) => GUIDE_WHO.map((w) => ({ w, steps: GUIDES[l][w].steps.map((s) => [s.path, s.lines.length]), faq: GUIDES[l][w].faq.length }));
    expect(shape("vi")).toEqual(shape("ko"));
    expect(shape("en")).toEqual(shape("ko"));
  });
});
