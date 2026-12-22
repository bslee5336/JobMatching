import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { BANK, itemOf } from "@/lib/leveltest/bank";
import { drawItems, grade, levelOf, nextAttemptAt, optionOrder, PER_LEVEL } from "./levelTest";
import { approvalNeedsNote, canResubmit, missingOrgDocs, requiredOrgDocs } from "./orgDocs";
import { candidateAlias, evaluationSummary, inviteState, matchesFilters, parseFilters, searchSideOf, type SearchCandidate } from "./hiring";
import { deviceName, leaveBlock } from "./account";

describe("level test", () => {
  it("bank: unique ids, 8 per level, 4 distinct options", () => {
    expect(new Set(BANK.map((i) => i.id)).size).toBe(BANK.length);
    for (let l = 1; l <= 6; l++) expect(BANK.filter((i) => i.level === l)).toHaveLength(8);
    for (const i of BANK) expect(new Set(i.options).size).toBe(4);
  });
  it("draws 4 per level and avoids items seen last time", () => {
    const a = drawItems(BANK);
    expect(a).toHaveLength(24);
    for (let l = 1; l <= 6; l++) expect(a.filter((id) => itemOf(id)!.level === l)).toHaveLength(PER_LEVEL);
    expect(drawItems(BANK, a).some((id) => a.includes(id))).toBe(false);
  });
  it("option order is a stable permutation and moves the answer around", () => {
    expect(optionOrder("t", "L1-1")).toEqual(optionOrder("t", "L1-1"));
    const pos = BANK.map((i) => optionOrder("test1", i.id).indexOf(0));
    expect([...optionOrder("t", "L3-2")].sort()).toEqual([0, 1, 2, 3]);
    expect(new Set(pos).size).toBe(4);
  });
  it("grades by level; a gap stops the level", () => {
    const items = drawItems(BANK).map((id) => itemOf(id)!);
    const right = (max: number) => Object.fromEntries(items.filter((i) => i.level <= max).map((i) => [i.id, optionOrder("x", i.id).indexOf(0)]));
    expect(grade("x", items, right(6)).level).toBe(6);
    expect(grade("x", items, right(3))).toEqual({ correct: [4, 4, 4, 0, 0, 0], level: 3 });
    expect(grade("x", items, {}).level).toBe(0);
    expect(levelOf([4, 2, 4, 4, 4, 4])).toBe(1);
  });
  it("retry waits 7 days after finishing, 1 day after timing out", () => {
    const now = new Date("2027-01-10T00:00:00Z");
    const at = (d: number) => new Date(now.getTime() - d * 86400_000);
    expect(nextAttemptAt(null, now)).toBeNull();
    expect(nextAttemptAt({ status: "DONE", startedAt: at(6) }, now)).not.toBeNull();
    expect(nextAttemptAt({ status: "DONE", startedAt: at(7) }, now)).toBeNull();
    expect(nextAttemptAt({ status: "EXPIRED", startedAt: at(2) }, now)).toBeNull();
  });
});

describe("org documents", () => {
  it("agencies and labor agents also need a license", () => {
    expect(requiredOrgDocs("COMPANY")).toEqual(["BIZ_REG"]);
    expect(requiredOrgDocs("LABOR_AGENT")).toEqual(["BIZ_REG", "LICENSE"]);
  });
  it("a rejected file does not count", () => {
    expect(missingOrgDocs("STUDY_AGENCY", [{ kind: "BIZ_REG", status: "REJECTED" }, { kind: "LICENSE", status: "PENDING" }])).toEqual(["BIZ_REG"]);
    expect(approvalNeedsNote(["BIZ_REG"], " ")).toBe(true);
    expect(approvalNeedsNote([], null)).toBe(false);
    expect(canResubmit("REJECTED", [])).toBe(true);
    expect(canResubmit("SUSPENDED", [])).toBe(false);
  });
});

const cand = (o: Partial<SearchCandidate> = {}): SearchCandidate => ({
  goals: ["JOB_KR"], skills: ["Hàn TIG", "CNC"], highestEdu: "COLLEGE", experienceMonths: 24, eduVerifiedAt: null, expVerifiedAt: null,
  jobPreference: { workCountries: ["KR"], jobCategories: ["WELDING"] }, studyPreference: null,
  languageScores: [{ test: "TOPIK_II", level: 3, verified: "PENDING" }, { test: "INTERNAL", level: 6, verified: "PENDING" }], ...o,
});

describe("candidate search", () => {
  it("filters by conditions; accents are ignored", () => {
    expect(matchesFilters(cand(), "JOB", { country: "KR", category: "WELDING", minTopik: 3, minExp: 24, minEdu: "COLLEGE", q: "han tig" })).toBe(true);
    expect(matchesFilters(cand(), "JOB", { country: "VN" })).toBe(false);
    expect(matchesFilters(cand(), "JOB", { minEdu: "BACHELOR" })).toBe(false);
    expect(matchesFilters(cand(), "STUDY", {})).toBe(false);
  });
  it("the internal level test never satisfies a TOPIK filter; rejected scores do not count", () => {
    expect(matchesFilters(cand(), "JOB", { minTopik: 4 })).toBe(false);
    expect(matchesFilters(cand({ languageScores: [{ test: "TOPIK_II", level: 5, verified: "REJECTED" }] }), "JOB", { minTopik: 1 })).toBe(false);
  });
  it("verified only looks at the values used in the filter", () => {
    expect(matchesFilters(cand(), "JOB", { verified: true })).toBe(false);
    expect(matchesFilters(cand({ eduVerifiedAt: new Date() }), "JOB", { verified: true })).toBe(true);
    expect(matchesFilters(cand({ eduVerifiedAt: new Date() }), "JOB", { verified: true, minTopik: 3 })).toBe(false);
  });
  it("ignores junk query values", () => {
    expect(parseFilters({ country: "US", minTopik: "9", minExp: "-3", q: "  ", minEdu: ["x"] })).toEqual({});
    expect(searchSideOf("STUDY_AGENCY")).toBeNull();
  });
  it("alias differs per organisation", () => {
    expect(candidateAlias("o1", "c")).toBe(candidateAlias("o1", "c"));
    expect(candidateAlias("o1", "c")).not.toBe(candidateAlias("o2", "c"));
  });
  it("summarises evaluations and expires old invitations", () => {
    expect(evaluationSummary([])).toBeNull();
    expect(evaluationSummary([{ skill: 5, communication: 4, fit: 3, recommendation: "YES" }, { skill: 2, communication: 2, fit: 2, recommendation: "NO" }])).toEqual({ avg: 3, count: 2, votes: { YES: 1, HOLD: 0, NO: 1 } });
    expect(inviteState({ status: "PENDING", expiresAt: new Date(0) })).toBe("EXPIRED");
    expect(inviteState({ status: "ACCEPTED", expiresAt: new Date(0) })).toBe("ACCEPTED");
  });
});

describe("account", () => {
  const base = { role: "OWNER", otherMembers: 0, activeApplications: 0, activeEngagements: 0, unpaid: 0, activeDeployments: 0 };
  it("an owner cannot leave open work behind", () => {
    expect(leaveBlock(base)).toBeNull();
    expect(leaveBlock({ ...base, otherMembers: 1 })).toBe("orgMembers");
    expect(leaveBlock({ ...base, activeEngagements: 1 })).toBe("orgActive");
    expect(leaveBlock({ ...base, unpaid: 1 })).toBe("orgUnpaid");
    expect(leaveBlock({ ...base, role: "MEMBER", otherMembers: 3, activeApplications: 9 })).toBeNull();
  });
  it("names devices", () => {
    expect(deviceName("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36")).toBe("Chrome · macOS");
    expect(deviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Version/18.0 Mobile Safari/604.1")).toBe("Safari · iOS");
    expect(deviceName(null)).toBeNull();
  });
});
