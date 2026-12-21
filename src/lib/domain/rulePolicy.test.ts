import { describe, expect, it } from "vitest";
import { DEFAULT_POLICY, changedFields, parsePolicy, policyFromForm, statusOnlyText } from "./rulePolicy";
import { evaluateJob, evaluateProgram } from "./eligibility";
import { policyImpact } from "./ruleImpact";

function form(over: Record<string, string> = {}, forbidden = ["E-9"]) {
  const base: Record<string, string> = {
    statusOnlyVisas: statusOnlyText(DEFAULT_POLICY),
    minEdu_LANG: "HIGH_SCHOOL",
    minEdu_BACHELOR: "HIGH_SCHOOL",
    minEdu_MASTER: "BACHELOR",
    minEdu_PHD: "MASTER",
    e7MinEduHard: "1",
    krGradExperienceWaiver: "1",
    krGradWindowMonths: "6",
    termsPerTopikLevel: "2",
    monthsPerTerm: "3",
    ...Object.fromEntries(Object.entries(DEFAULT_POLICY.severity).map(([k, v]) => [`sev_${k}`, v])),
    ...over,
  };
  return policyFromForm((k) => base[k] ?? null, (k) => (k === "forbiddenVisas" ? forbidden : []));
}

describe("rule policy", () => {
  it("기본 폼 값 → 기본 정책과 같다", () => {
    const r = form();
    expect(r.ok && changedFields(DEFAULT_POLICY, r.policy)).toEqual([]);
  });
  it("잘못된 값은 칸 이름과 함께 거부", () => {
    expect(form({ krGradWindowMonths: "99" })).toEqual({ ok: false, field: "krGradWindowMonths" });
    expect(form({ sev_MIN_TOPIK: "MAYBE" })).toEqual({ ok: false, field: "severity" });
    expect(form({ statusOnlyVisas: "F-4 F-4" })).toEqual({ ok: false, field: "statusOnlyVisas" });
    expect(form({}, [])).toEqual({ ok: false, field: "forbiddenVisas" });
    expect(form({}, ["E-9", "E-7-1", "E-7-2", "E-7-3", "E-7-4", "D-10", "F-2", "F-4", "F-5", "F-6", "H-2"])).toEqual({ ok: false, field: "forbiddenVisas" });
  });
  it("저장 값이 깨져도 기본값으로 판정이 멈추지 않는다, 빠진 칸은 채운다", () => {
    expect(parsePolicy("nope")).toEqual(DEFAULT_POLICY);
    expect(parsePolicy({ severity: { MIN_TOPIK: "HARD" } }).severity.MIN_TOPIK).toBe("HARD");
    expect(parsePolicy({ severity: { MIN_TOPIK: "HARD" } }).severity.MIN_GPA).toBe("SOFT");
  });
  it("정책이 판정을 바꾼다: TOPIK HARD, 금지 비자 추가, 과정 기본 학력", () => {
    const hard = { ...DEFAULT_POLICY, severity: { ...DEFAULT_POLICY.severity, MIN_TOPIK: "HARD" as const } };
    const job = { workCountry: "KR", visaTypes: ["E-7-3"], minTopik: 3 };
    expect(evaluateJob({ locale: "vi", topikLevel: 2 }, job).status).toBe("NEEDS_ACTION");
    expect(evaluateJob({ locale: "vi", topikLevel: 2 }, job, hard).status).toBe("INELIGIBLE");
    const noH2 = { ...DEFAULT_POLICY, forbiddenVisas: ["E-9", "H-2"] };
    expect(evaluateJob({ locale: "vi" }, { workCountry: "KR", visaTypes: ["H-2"] }, noH2).results[0]).toMatchObject({ code: "VISA_ALLOWED", passed: false });
    const masterNeedsMaster = { ...DEFAULT_POLICY, defaultMinEdu: { ...DEFAULT_POLICY.defaultMinEdu, MASTER: "MASTER" as const } };
    expect(evaluateProgram({ locale: "vi", highestEdu: "BACHELOR" }, { level: "MASTER" }).status).not.toBe("INELIGIBLE");
    expect(evaluateProgram({ locale: "vi", highestEdu: "BACHELOR" }, { level: "MASTER" }, masterNeedsMaster).status).toBe("INELIGIBLE");
  });
  it("영향 미리보기: 막히는 쌍과 풀리는 쌍을 센다", () => {
    const hard = { ...DEFAULT_POLICY, severity: { ...DEFAULT_POLICY.severity, MIN_TOPIK: "HARD" as const } };
    const opps = [{ type: "JOB" as const, id: "j1", title: "CNC", data: { workCountry: "KR", visaTypes: ["E-7-3"], minTopik: 3 } }];
    const cands = [{ locale: "vi", topikLevel: 2 }, { locale: "vi", topikLevel: 4 }];
    const i = policyImpact(cands, opps, DEFAULT_POLICY, hard);
    expect(i).toMatchObject({ pairs: 2, blocked: 1, unblocked: 0 });
    expect(policyImpact(cands, opps, hard, DEFAULT_POLICY)).toMatchObject({ blocked: 0, unblocked: 1 });
    expect(i.top[0]).toMatchObject({ id: "j1", blocked: 1 });
  });
});

import { costUsd, summarizeCost } from "./aiCost";
describe("ai cost", () => {
  it("모델 단가로 계산, 모르는 모델은 표시", () => {
    expect(costUsd({ model: "claude-opus-5-5", inputTokens: 1_000_000, outputTokens: 100_000, cacheReadTokens: 0, cacheWriteTokens: 0 }).usd).toBeCloseTo(6);
    expect(costUsd({ model: "mystery", inputTokens: 1, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }).known).toBe(false);
    const s = summarizeCost([
      { kind: "CHAT", model: "claude-opus-5-5", inputTokens: 500_000, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, startedAt: new Date("2026-12-20T03:00:00Z") },
      { kind: "CHAT", model: "claude-opus-5-5", inputTokens: 500_000, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, startedAt: new Date("2026-12-21T03:00:00Z") },
    ]);
    expect(s.total).toBeCloseTo(4);
    expect(s.kinds[0]).toMatchObject({ kind: "CHAT", runs: 2 });
    expect(s.days.length).toBe(2);
  });
});
