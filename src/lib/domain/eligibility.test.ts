import { describe, expect, it } from "vitest";
import { evaluateAgencyService, evaluateJob, evaluateProgram, evaluateProxy, summarize, type CandidateFacts, isKrGraduate } from "./eligibility";

const base: CandidateFacts = { locale: "vi" };

describe("evaluateJob", () => {
  const krE7 = { workCountry: "KR", visaTypes: ["E-7-3"], minTopik: 3, minExperienceMonths: 24, minEdu: "HIGH_SCHOOL" };

  it("모든 조건을 충족하면 ELIGIBLE", () => {
    const v = evaluateJob(
      { ...base, highestEdu: "COLLEGE", experienceMonths: 36, topikLevel: 3, workCountries: ["KR"] },
      krE7,
    );
    expect(v.status).toBe("ELIGIBLE");
  });

  it("E-9 공고는 HARD 위반으로 INELIGIBLE", () => {
    const v = evaluateJob({ ...base, topikLevel: 6 }, { workCountry: "KR", visaTypes: ["E-9"] });
    expect(v.status).toBe("INELIGIBLE");
    expect(v.results.find((r) => r.code === "VISA_ALLOWED")?.passed).toBe(false);
  });

  it("한국 공고에 비자 유형이 없으면 INELIGIBLE", () => {
    expect(evaluateJob(base, { workCountry: "KR", visaTypes: [] }).status).toBe("INELIGIBLE");
  });

  it("TOPIK 미달은 SOFT → NEEDS_ACTION", () => {
    const v = evaluateJob({ ...base, highestEdu: "HIGH_SCHOOL", experienceMonths: 30, topikLevel: 2 }, krE7);
    expect(v.status).toBe("NEEDS_ACTION");
    const topik = v.results.find((r) => r.code === "MIN_TOPIK");
    expect(topik).toMatchObject({ passed: false, params: { required: 3, current: 2 } });
  });

  it("E-7 전용 공고의 학력 미달은 HARD", () => {
    const v = evaluateJob({ ...base, highestEdu: "MIDDLE_SCHOOL", experienceMonths: 30, topikLevel: 4 }, krE7);
    expect(v.status).toBe("INELIGIBLE");
  });

  it("E-7 외 비자가 섞이면 학력 미달은 SOFT", () => {
    const v = evaluateJob(
      { ...base, highestEdu: "MIDDLE_SCHOOL", experienceMonths: 30, topikLevel: 4 },
      { ...krE7, visaTypes: ["E-7-3", "F-4"] },
    );
    expect(v.status).toBe("NEEDS_ACTION");
  });

  it("정보가 없으면 판단 불가(null) → NEEDS_ACTION", () => {
    // 학력 정보가 없으면 HARD 규칙이라도 '불가'가 아니라 '보완 필요'로 본다
    const v = evaluateJob(base, krE7);
    expect(v.status).toBe("NEEDS_ACTION");
    expect(v.results.find((r) => r.code === "MIN_EDU")?.passed).toBeNull();
  });

  it("베트남 현지 공고는 비자 규칙을 적용하지 않는다", () => {
    const v = evaluateJob({ ...base, topikLevel: 4, workCountries: ["VN"] }, { workCountry: "VN", visaTypes: [], minTopik: 4 });
    expect(v.status).toBe("ELIGIBLE");
    expect(v.results.some((r) => r.code === "VISA_ALLOWED")).toBe(false);
  });

  it("희망 근무국가와 다르면 SOFT", () => {
    const v = evaluateJob({ ...base, workCountries: ["VN"] }, { workCountry: "KR", visaTypes: ["E-7-1"] });
    expect(v.status).toBe("NEEDS_ACTION");
  });
});

describe("evaluateProgram", () => {
  it("학사 과정은 고졸 이상 필요 (HARD)", () => {
    expect(evaluateProgram({ ...base, highestEdu: "MIDDLE_SCHOOL" }, { level: "BACHELOR" }).status).toBe("INELIGIBLE");
    expect(evaluateProgram({ ...base, highestEdu: "HIGH_SCHOOL" }, { level: "BACHELOR" }).status).toBe("ELIGIBLE");
  });

  it("석사 과정 기본 학력은 학사", () => {
    expect(evaluateProgram({ ...base, highestEdu: "COLLEGE" }, { level: "MASTER" }).status).toBe("INELIGIBLE");
  });

  it("어학 요건은 TOPIK 또는 IELTS 중 하나만 충족해도 된다", () => {
    const p = { level: "BACHELOR", minTopik: 3, minIelts: 5.5 };
    expect(evaluateProgram({ ...base, highestEdu: "HIGH_SCHOOL", ieltsScore: 6 }, p).status).toBe("ELIGIBLE");
    expect(evaluateProgram({ ...base, highestEdu: "HIGH_SCHOOL", topikLevel: 3 }, p).status).toBe("ELIGIBLE");
    const v = evaluateProgram({ ...base, highestEdu: "HIGH_SCHOOL", topikLevel: 2 }, p);
    expect(v.status).toBe("NEEDS_ACTION");
    expect(v.results.find((r) => r.code === "LANGUAGE_REQ")?.passed).toBe(false);
  });

  it("재정 증빙 부족은 SOFT", () => {
    const v = evaluateProgram({ ...base, highestEdu: "HIGH_SCHOOL", provableFundsUsd: 5000 }, { level: "LANG", minFundsUsd: 10000 });
    expect(v.status).toBe("NEEDS_ACTION");
  });

  it("희망 과정과 다르면 SOFT", () => {
    const v = evaluateProgram({ ...base, highestEdu: "BACHELOR", studyLevels: ["LANG"] }, { level: "MASTER" });
    expect(v.status).toBe("NEEDS_ACTION");
  });
});

describe("evaluateAgencyService", () => {
  const svc = { levels: ["LANG", "BACHELOR"], consultLangs: ["vi", "ko"], branches: ["Hanoi"], online: false };

  it("희망 과정이 서비스 분야와 겹치지 않으면 INELIGIBLE", () => {
    expect(evaluateAgencyService({ ...base, studyLevels: ["PHD"] }, svc).status).toBe("INELIGIBLE");
  });

  it("과정·언어·지점이 맞으면 ELIGIBLE", () => {
    expect(evaluateAgencyService({ ...base, studyLevels: ["LANG"], residence: "hanoi" }, svc).status).toBe("ELIGIBLE");
  });

  it("온라인 상담 가능하면 지점 규칙 생략", () => {
    const v = evaluateAgencyService({ ...base, studyLevels: ["LANG"], residence: "Da Nang" }, { ...svc, online: true });
    expect(v.results.some((r) => r.code === "BRANCH")).toBe(false);
    expect(v.status).toBe("ELIGIBLE");
  });

  it("상담 언어 불일치는 SOFT", () => {
    expect(evaluateAgencyService({ locale: "en", studyLevels: ["LANG"], residence: "Hanoi" }, svc).status).toBe("NEEDS_ACTION");
  });
});

describe("VISA_STATUS (existing Korean status required)", () => {
  const base = { locale: "vi", workCountries: ["KR"] };
  const job = { workCountry: "KR", visaTypes: ["F-4", "H-2"], minTopik: null, minExperienceMonths: null, minEdu: null };
  it("blocks a candidate without the status", () => {
    const v = evaluateJob({ ...base, currentVisa: null }, job);
    expect(v.status).toBe("INELIGIBLE");
    expect(v.results.find((r) => r.code === "VISA_STATUS")?.passed).toBe(false);
  });
  it("accepts a holder, whatever the spelling", () => {
    expect(evaluateJob({ ...base, currentVisa: "h2" }, job).status).toBe("ELIGIBLE");
    expect(evaluateJob({ ...base, currentVisa: "F 4" }, job).status).toBe("ELIGIBLE");
  });
  it("lets E-9 workers in Korea apply to E-7-4 only postings", () => {
    const e74 = { ...job, visaTypes: ["E-7-4"] };
    expect(evaluateJob({ ...base, currentVisa: "E-9" }, e74).status).toBe("ELIGIBLE");
    expect(evaluateJob({ ...base, currentVisa: "E74" }, e74).status).toBe("ELIGIBLE");
    expect(evaluateJob({ ...base, currentVisa: null }, e74).status).toBe("INELIGIBLE");
  });
  it("does not apply when a sponsorship visa is also offered", () => {
    const mixed = { ...job, visaTypes: ["E-7-1", "F-2"] };
    expect(evaluateJob({ ...base, currentVisa: null }, mixed).results.some((r) => r.code === "VISA_STATUS")).toBe(false);
  });
});

describe("F5 proxy rules", () => {
  const ok = { acceptsAgencyApplications: true, partnershipActive: true, delegated: true };
  const empty = summarize([]);
  it("keeps the base verdict when all proxy conditions hold", () => {
    expect(evaluateProxy(empty, ok).status).toBe("ELIGIBLE");
  });
  it.each([
    ["acceptsAgencyApplications", "AGENCY_PROXY"],
    ["partnershipActive", "AGENCY_PARTNERSHIP"],
    ["delegated", "DELEGATION"],
  ] as const)("is ineligible without %s", (key, code) => {
    const v = evaluateProxy(empty, { ...ok, [key]: false });
    expect(v.status).toBe("INELIGIBLE");
    expect(v.results.find((r) => r.code === code)?.passed).toBe(false);
  });
});

describe("Phase 4: 국내 대학 졸업생 → E-7·D-10", () => {
  const now = new Date("2026-12-21T00:00:00Z");
  it("졸업 예정 6개월 이내까지 졸업생으로 본다", () => {
    expect(isKrGraduate("BACHELOR", "2026-02", now)).toBe(true);
    expect(isKrGraduate("BACHELOR", "2027-06", now)).toBe(true);
    expect(isKrGraduate("BACHELOR", "2027-08", now)).toBe(false);
    expect(isKrGraduate(null, "2026-02", now)).toBe(false);
    expect(isKrGraduate("MASTER", "2026-13", now)).toBe(false);
  });

  const e7 = { workCountry: "KR", visaTypes: ["E-7-1"], minEdu: "BACHELOR", minExperienceMonths: 24 };
  it("E-7 공고: 국내 학위 소지자는 경력 요건 면제 + 안내 규칙", () => {
    const base = { locale: "vi", highestEdu: "BACHELOR", experienceMonths: 0 };
    expect(evaluateJob(base, e7).status).toBe("NEEDS_ACTION");
    const grad = evaluateJob({ ...base, krGraduate: true }, e7);
    expect(grad.status).toBe("ELIGIBLE");
    expect(grad.results.find((r) => r.code === "KR_GRADUATE")?.passed).toBe(true);
  });

  it("D-10 전용 공고: D-2 유학생도 지원 가능", () => {
    const d10 = { workCountry: "KR", visaTypes: ["D-10"] };
    expect(evaluateJob({ locale: "vi", currentVisa: "D-2" }, d10).status).not.toBe("INELIGIBLE");
    expect(evaluateJob({ locale: "vi", currentVisa: "" }, d10).status).toBe("INELIGIBLE");
  });
});
