import { describe, expect, it } from "vitest";
import { nameNeedsApproval, normalizeWebsite, profileProblem } from "./orgProfile";
import { jobPostingLd, languageUrls, ldJson, snippet } from "@/lib/site";
import { navItems } from "@/lib/nav";
import ko from "@/dictionaries/ko.json";
import type { Dictionary } from "@/lib/i18n/dictionaries";

describe("org profile", () => {
  it("accepts only http(s) sites", () => {
    expect(normalizeWebsite("www.example.com")).toBe("https://www.example.com/");
    expect(normalizeWebsite("  ")).toBeNull();
    for (const bad of ["javascript:alert(1)", "ftp://x.com", "https://localhost", "https://a:b@x.com", "not a url"]) expect(normalizeWebsite(bad)).toBeUndefined();
  });
  it("blocks deposits, discrimination and off-platform contacts", () => {
    expect(profileProblem("COMPANY", "입사 전 보증금이 필요합니다")).toBe("fee");
    expect(profileProblem("STUDY_AGENCY", "상담 후 보증금 안내")).toBeNull();
    expect(profileProblem("UNIVERSITY", "문의: zalo 0912 345 678")).toBe("contact");
    // 이름·지역 칸에 적어도 걸린다
    expect(profileProblem("COMPANY", "Cty ABC zalo 0912 345 678", "", "Seoul", "")).toBe("contact");
    expect(profileProblem("COMPANY", "", "ABC", "Hà Nội (đặt cọc 5 triệu)", "")).toBe("fee");
    expect(profileProblem("COMPANY", "Công ty TNHH Hanbit", "Hanbit Precision Co., Ltd.", "Gyeonggi-do", "")).toBeNull();
    expect(profileProblem("COMPANY", "30년 역사의 정밀 부품 회사입니다.")).toBeNull();
  });
});

it("names are locked behind approval once verified, also while suspended", () => {
  expect(["PENDING", "REJECTED", "VERIFIED", "SUSPENDED"].map(nameNeedsApproval)).toEqual([false, false, true, true]);
});

describe("site metadata", () => {
  it("links every language and a default", () => {
    expect(Object.keys(languageUrls("/x")).sort()).toEqual(["en", "ko", "vi", "x-default"]);
  });
  it("cuts long text", () => expect(snippet("a ".repeat(200), 20).length).toBeLessThanOrEqual(20));
  it("JobPosting cannot break out of the script tag", () => {
    const ld = jobPostingLd({ id: "1", title: "</script><b>", description: "a\n<img>", publishedAt: null, createdAt: new Date("2026-12-01"), workCountry: "KR", region: "Seoul", salaryMin: 1, salaryMax: null, currency: "KRW", org: { id: "o", nameKo: "가", nameEn: null } }, "가");
    expect(ldJson(ld)).not.toContain("</script>");
    expect(ld.description).toBe("<p>a<br>&lt;img&gt;</p>");
    expect(ld.datePosted).toBe("2026-12-01");
  });
});

it("menu items depend on role and organization type", () => {
  const paths = (r?: string, o?: string) => navItems(r, o, ko as unknown as Dictionary).map((i) => i.path);
  expect(paths()).toEqual(["/opportunities", "/news"]);
  expect(paths("ORG_MEMBER", "STUDY_AGENCY")).not.toContain("/org/candidates");
  expect(paths("ORG_MEMBER", "COMPANY")).toContain("/org/candidates");
  expect(paths("ORG_MEMBER", "LABOR_AGENT")).toContain("/org/workers");
});
