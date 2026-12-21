import { describe, expect, it } from "vitest";
import { estimateTerms, planStudyPath, type PlanProgram } from "./pathplan";
import { DEFAULT_POLICY } from "./rulePolicy";

const prog = (id: string, over: Partial<PlanProgram>): PlanProgram => ({ id, title: id, orgId: "u1", orgName: "A대", level: "BACHELOR", ...over });

const programs: PlanProgram[] = [
  prog("lang-a", { level: "LANG" }),
  prog("lang-b", { level: "LANG", orgId: "u2", orgName: "B대" }),
  prog("ba-easy", { minTopik: 3 }),
  prog("ba-hard", { minTopik: 4, minGpa: 3.5 }),
  prog("ma", { level: "MASTER", minTopik: 4, orgId: "u2", orgName: "B대" }),
];

describe("study path planner", () => {
  it("학기 추정은 정책 값으로", () => {
    expect(estimateTerms(1, 3)).toBe(4);
    expect(estimateTerms(4, 3)).toBe(0);
    expect(estimateTerms(1, 3, { ...DEFAULT_POLICY, termsPerTopikLevel: 1.5 })).toBe(3);
  });

  it("바로 지원 / 어학 경로 / 막힘으로 나눈다", () => {
    const c = { locale: "vi", highestEdu: "HIGH_SCHOOL", topikLevel: 3, gpa: 3.0 };
    const plan = planStudyPath(c, programs, []);
    expect(plan.direct.map((d) => d.program.id)).toEqual(["ba-easy"]);
    // ba-hard: TOPIK 4 필요 + GPA 보완
    const hard = plan.viaLanguage.find((r) => r.program.id === "ba-hard")!;
    expect(hard).toMatchObject({ targetTopik: 4, currentTopik: 3, estTerms: 2, estMonths: 6 });
    expect(hard.steps.map((s) => s.code)).toEqual(["MIN_GPA"]);
    // 같은 학교 어학과정 먼저
    expect(hard.options[0]).toMatchObject({ kind: "LANG", programId: "lang-a", sameSchool: true });
    // 석사는 학사 학위가 없어 막힘 (HARD)
    expect(plan.blocked.map((b) => b.program.id)).toEqual(["ma"]);
    expect(plan.blocked[0].steps[0].code).toBe("MIN_EDU");
    expect(plan.langCourses).toBe(2);
  });

  it("Pathway 패키지를 먼저, 패키지의 TOPIK 조건을 목표로", () => {
    const c = { locale: "vi", highestEdu: "HIGH_SCHOOL", topikLevel: 1 };
    const plan = planStudyPath(c, programs, [{ id: "pw1", title: "B대 어학→학사", langProgramId: "lang-b", degreeProgramId: "ba-hard", minTopik: 3 }]);
    expect(plan.viaLanguage[0].program.id).toBe("ba-hard");
    expect(plan.viaLanguage[0].options[0]).toMatchObject({ kind: "PATHWAY", pathwayId: "pw1" });
    expect(plan.viaLanguage[0].targetTopik).toBe(3);
  });

  it("어학 요건이 HARD여도 어학 경로로 보여 준다", () => {
    const hardLang = { ...DEFAULT_POLICY, severity: { ...DEFAULT_POLICY.severity, LANGUAGE_REQ: "HARD" as const } };
    const plan = planStudyPath({ locale: "vi", highestEdu: "HIGH_SCHOOL", topikLevel: 2 }, programs, [], hardLang);
    expect(plan.viaLanguage.map((r) => r.program.id)).toContain("ba-easy");
    expect(plan.direct).toEqual([]);
  });

  it("어학연수만 희망해도 학위과정 경로를 보여 준다", () => {
    const plan = planStudyPath({ locale: "vi", highestEdu: "HIGH_SCHOOL", topikLevel: 2, studyLevels: ["LANG"] }, programs, []);
    expect(plan.viaLanguage.map((r) => r.program.id)).toEqual(expect.arrayContaining(["ba-easy", "ba-hard"]));
    // 희망 과정 불일치는 보완 단계로 보여 주지 않는다
    expect(plan.viaLanguage.flatMap((r) => r.steps.map((s) => s.code))).not.toContain("LEVEL_MATCH");
  });

  it("희망 과정 수준만", () => {
    const plan = planStudyPath({ locale: "vi", highestEdu: "BACHELOR", topikLevel: 5, studyLevels: ["MASTER"] }, programs, []);
    expect(plan.direct.map((d) => d.program.id)).toEqual(["ma"]);
  });
});
