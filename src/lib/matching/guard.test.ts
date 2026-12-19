import { describe, expect, it } from "vitest";
import { allowedNumbersFor, guardRankings, hasForbiddenTerm, numbersIn, passRate, type GuardItem } from "./guard";
import { prefilterScore, ruleReasons, toAiFacts, type CandidateMatchInput, type OppMatchInput } from "./features";
import { evaluateJob } from "@/lib/domain/eligibility";

const candidate: CandidateMatchInput = {
  locale: "vi",
  residence: "Hà Nội",
  highestEdu: "HIGH_SCHOOL",
  experienceMonths: 36,
  topikLevel: 3,
  ieltsScore: null,
  gpa: null,
  provableFundsUsd: null,
  workCountries: ["KR"],
  studyLevels: [],
  goals: ["JOB_KR"],
  skills: ["CO2", "TIG"],
  summary: "Thợ hàn 3 năm kinh nghiệm",
  jobCategories: ["WELDING"],
  minSalary: null,
  salaryCurrency: null,
  majors: [],
};

const job: OppMatchInput = {
  type: "JOB",
  id: "job1",
  title: "조선소 용접공 (E-7-3)",
  orgName: "새한용접기술",
  category: "WELDING",
  workCountry: "KR",
  region: "경남 창원",
  visaTypes: ["E-7-3"],
  minTopik: 2,
  minExperienceMonths: 24,
  minEdu: "HIGH_SCHOOL",
  salaryMin: 3_400_000,
  salaryMax: 4_200_000,
  currency: "KRW",
  housing: true,
  description: "선박 블록 CO2·TIG 용접",
};

const facts = toAiFacts(candidate);
const item: GuardItem = { id: "job1", facts, opp: job, openRuleCodes: ["MIN_EDU"] };
const reason = (field: string, ko: string, vi = "Phù hợp", en = "Good match") => ({ field, ko, vi, en }) as never;

describe("numbers", () => {
  it("parses thousands separators and decimals", () => {
    expect(numbersIn("월 3,400,000원, IELTS 5.5, TOPIK 3급")).toEqual([3400000, 5.5, 3]);
    expect(numbersIn("16.000.000 VND")).toEqual([16000000]);
  });
  it("allows only the field's own numbers and matching unit conversions", () => {
    const exp = allowedNumbersFor("experience.months", facts, job);
    expect(exp.has(3)).toBe(true); // 36개월 = 3년
    expect(exp.has(2)).toBe(true); // 요구 24개월 = 2년
    expect(exp.has(340)).toBe(false); // 급여는 경력 이유에 쓸 수 없음
    expect(allowedNumbersFor("pref.minSalary", facts, job).has(340)).toBe(true); // 3,400,000원 = 340만원
    const topik = allowedNumbersFor("language.topik", facts, job);
    expect([...topik].sort()).toEqual([2, 3]); // 후보자 3급, 요구 2급만
    expect(allowedNumbersFor("pref.jobCategories", facts, job).has(7)).toBe(true); // 제목의 비자 코드 E-7-3
  });
  it("rejects a number that only appears in an unrelated field", () => {
    const program = { ...job, intake: "2027-09" };
    const g = guardRankings([{ id: "job1", score: 80, reasons: [reason("language.topik", "TOPIK 9급 보유", "TOPIK 9", "TOPIK 9")], gapActions: [] }], [{ ...item, opp: program }]);
    expect(g.dropped).toBe(1);
  });
});

describe("forbidden terms", () => {
  it("catches age, gender and origin in three languages", () => {
    expect(hasForbiddenTerm("25세로 젊어서 적합")).toBe(true);
    expect(hasForbiddenTerm("Ứng viên nam giới phù hợp")).toBe(true);
    expect(hasForbiddenTerm("Young male candidate")).toBe(true);
  });
  it("does not flag ordinary words that contain the letters", () => {
    expect(hasForbiddenTerm("Korean language skills and package handling")).toBe(false);
    expect(hasForbiddenTerm("TOPIK 3급으로 요건 충족")).toBe(false);
  });
});

describe("guardRankings", () => {
  it("keeps grounded reasons and drops invented ones", () => {
    const g = guardRankings(
      [
        {
          id: "job1",
          score: 120,
          reasons: [
            reason("experience.months", "용접 경력 3년으로 요구 경력 2년 충족", "3 năm kinh nghiệm", "3 years of experience"),
            reason("language.topik", "TOPIK 5급 보유", "TOPIK 5", "TOPIK 5"), // 입력에 없는 숫자
            reason("language.ielts", "IELTS 성적 우수"), // 값이 없는 필드
            reason("skills", "젊은 25세 남성"), // 차별 표현
          ],
          gapActions: [
            { ruleId: "MIN_EDU", ko: "졸업증명서 준비", vi: "Chuẩn bị bằng tốt nghiệp", en: "Prepare your diploma" },
            { ruleId: "MIN_TOPIK", ko: "TOPIK 응시", vi: "Thi TOPIK", en: "Take TOPIK" }, // 규칙 엔진이 지적하지 않은 항목
          ],
        },
        { id: "job-not-in-input", score: 99, reasons: [], gapActions: [] },
      ],
      [item],
    );
    expect(g.rankings).toHaveLength(1);
    expect(g.rankings[0].score).toBe(100);
    expect(g.rankings[0].reasons.map((r) => r.field)).toEqual(["experience.months"]);
    expect(g.rankings[0].gapActions.map((a) => a.ruleId)).toEqual(["MIN_EDU"]);
    expect(g.checked).toBe(6);
    expect(g.dropped).toBe(4);
    expect(passRate(g)).toBeCloseTo(2 / 6);
  });
});

describe("prefilter and rule reasons", () => {
  it("scores a matching welding job high and explains it", () => {
    const v = evaluateJob(candidate, job);
    expect(v.status).toBe("ELIGIBLE");
    const { score } = prefilterScore(candidate, job, v);
    expect(score).toBeGreaterThanOrEqual(80);
    const reasons = ruleReasons(candidate, job, v);
    expect(reasons[0].field).toBe("pref.jobCategories");
    // 규칙 기반 이유도 Guard를 통과해야 한다
    const g = guardRankings([{ id: "job1", score, reasons, gapActions: [] }], [item]);
    expect(g.dropped).toBe(0);
  });
  it("ranks an unrelated job lower", () => {
    const office: OppMatchInput = { ...job, id: "job2", category: "OFFICE_ADMIN", title: "총무", description: "총무 업무", minTopik: 4 };
    const a = prefilterScore(candidate, job, evaluateJob(candidate, job)).score;
    const b = prefilterScore(candidate, office, evaluateJob(candidate, office)).score;
    expect(b).toBeLessThan(a);
  });
});
