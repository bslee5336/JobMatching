import { describe, expect, it } from "vitest";
import { candidateEmbedText, cosine, fromBytes, jobEmbedText, semanticBonus, textHash, toBytes } from "./embedding";

describe("vector bytes", () => {
  it("Float32 왕복", () => {
    const v = [0.25, -1.5, 3.125, 0];
    expect(Array.from(fromBytes(toBytes(v)))).toEqual(v);
    expect(toBytes(v).byteLength).toBe(16);
  });
  it("Buffer 일부(오프셋)에서도 읽는다", () => {
    const b = Buffer.concat([Buffer.alloc(3), Buffer.from(toBytes([1, 2]))]).subarray(3);
    expect(Array.from(fromBytes(b))).toEqual([1, 2]);
  });
});

describe("cosine", () => {
  it("같은 방향 1, 반대 -1, 직교 0, 길이 다르면 0", () => {
    const a = new Float32Array([1, 2, 3]);
    expect(cosine(a, new Float32Array([2, 4, 6]))).toBeCloseTo(1);
    expect(cosine(a, new Float32Array([-1, -2, -3]))).toBeCloseTo(-1);
    expect(cosine(new Float32Array([1, 0]), new Float32Array([0, 1]))).toBe(0);
    expect(cosine(a, new Float32Array([1, 2]))).toBe(0);
  });
});

describe("semanticBonus", () => {
  it("0.85 이하 0, 0.93 이상 8, 중간은 비례", () => {
    expect(semanticBonus(0.7)).toBe(0);
    expect(semanticBonus(0.85)).toBe(0);
    expect(semanticBonus(0.89)).toBe(4);
    expect(semanticBonus(0.95)).toBe(8);
    expect(semanticBonus(null)).toBe(0);
    expect(semanticBonus(NaN)).toBe(0);
  });
});

describe("embed text", () => {
  it("후보자 텍스트에 개인 식별 정보가 들어가지 않는다 (입력에 없음) · e5 접두어", () => {
    const t = candidateEmbedText({
      summary: "CNC 3년 경력",
      skills: ["CNC", "용접"],
      goals: ["JOB_KR"],
      highestEdu: "HIGH_SCHOOL",
      experienceMonths: 36,
      jobPreference: { jobCategories: ["MANUFACTURING"], workCountries: ["KR"] },
      studyPreference: null,
    });
    expect(t.startsWith("query: ")).toBe(true);
    expect(t).toContain("skills CNC, 용접");
    expect(t).toContain("experience 36 months");
  });
  it("공고 설명은 1500자로 자르고, 같은 글은 같은 해시", () => {
    const j = { title: "CNC", category: "MANUFACTURING", workCountry: "KR", visaTypes: ["E-7-3"], region: "화성", description: "x".repeat(5000) };
    expect(jobEmbedText(j).length).toBeLessThan(1700);
    expect(textHash(jobEmbedText(j))).toBe(textHash(jobEmbedText({ ...j })));
    expect(textHash(jobEmbedText(j))).not.toBe(textHash(jobEmbedText({ ...j, title: "QC" })));
  });
});
