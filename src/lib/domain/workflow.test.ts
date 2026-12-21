import { describe, expect, it } from "vitest";
import { canMessage, canTransitionApplication, canTransitionEngagement, nextApplicationStatuses, nextOfferStatuses, nextPartnershipStatuses, offerConditionMet, visibleToOrg, toggleDeploymentStep, deploymentProgress, pathwayNextStep } from "./workflow";
import { profileCompleteness } from "./completeness";

describe("지원 상태 전이", () => {
  it("기관은 접수 → 서류 → 면접 → 합격 순으로 진행", () => {
    expect(canTransitionApplication("SUBMITTED", "SCREENING", "ORG", true)).toBe(true);
    expect(canTransitionApplication("SCREENING", "INTERVIEW", "ORG", true)).toBe(true);
    expect(canTransitionApplication("INTERVIEW", "OFFERED", "ORG", true)).toBe(true);
  });

  it("합격 수락은 후보자만 할 수 있다", () => {
    expect(canTransitionApplication("OFFERED", "ACCEPTED", "ORG", true)).toBe(false);
    expect(canTransitionApplication("OFFERED", "ACCEPTED", "CANDIDATE", true)).toBe(true);
  });

  it("비자가 필요한 경우 ACCEPTED 다음은 VISA_PROCESSING", () => {
    expect(nextApplicationStatuses("ACCEPTED", "ORG", true)).toEqual(["VISA_PROCESSING"]);
    expect(nextApplicationStatuses("ACCEPTED", "ORG", false)).toEqual(["COMPLETED"]);
  });

  it("후보자는 진행 중일 때만 취소 가능", () => {
    expect(canTransitionApplication("INTERVIEW", "WITHDRAWN", "CANDIDATE", true)).toBe(true);
    expect(canTransitionApplication("ACCEPTED", "WITHDRAWN", "CANDIDATE", true)).toBe(false);
    expect(canTransitionApplication("REJECTED", "SCREENING", "ORG", true)).toBe(false);
  });

  it("후보자는 기관 단계를 진행시킬 수 없다", () => {
    expect(canTransitionApplication("SUBMITTED", "SCREENING", "CANDIDATE", true)).toBe(false);
  });
});

describe("유학원 상담 상태 전이", () => {
  it("유학원이 수락 → 상담 → 계약 → 진행 → 완료", () => {
    const steps = ["REQUESTED", "ACCEPTED", "CONSULTING", "CONTRACTED", "IN_PROGRESS", "COMPLETED"];
    for (let i = 0; i < steps.length - 1; i++) expect(canTransitionEngagement(steps[i], steps[i + 1], "ORG")).toBe(true);
  });
  it("학생은 계약 전까지 취소 가능", () => {
    expect(canTransitionEngagement("CONTRACTED", "CANCELLED", "CANDIDATE")).toBe(true);
    expect(canTransitionEngagement("IN_PROGRESS", "CANCELLED", "CANDIDATE")).toBe(false);
  });
});

describe("프로필 완성도", () => {
  const empty = { goals: [], hasJobPreference: false, hasStudyPreference: false, languageScoreCount: 0 };
  it("빈 프로필은 0", () => expect(profileCompleteness(empty).score).toBe(0));
  it("모두 채우면 100", () => {
    expect(
      profileCompleteness({
        birthDate: new Date("2000-01-01"),
        residence: "Hanoi",
        phone: "0900000000",
        summary: "저는 용접 경력 3년의 기술자입니다. 한국에서 일하고 싶습니다.",
        goals: ["JOB_KR", "STUDY_LANG"],
        highestEdu: "HIGH_SCHOOL",
        experienceMonths: 36,
        hasJobPreference: true,
        hasStudyPreference: true,
        languageScoreCount: 1,
      }).score,
    ).toBe(100);
  });
  it("유학 목표인데 유학 희망 조건이 없으면 preference 누락", () => {
    const r = profileCompleteness({ ...empty, goals: ["STUDY_DEGREE"], hasJobPreference: true });
    expect(r.missing).toContain("preference");
  });
});

describe("Phase 3 workflow", () => {
  it("proxy application needs the student's confirmation", () => {
    expect(nextApplicationStatuses("PENDING_STUDENT", "CANDIDATE", true)).toEqual(["SUBMITTED", "WITHDRAWN"]);
    expect(nextApplicationStatuses("PENDING_STUDENT", "AGENCY", true)).toEqual(["WITHDRAWN"]);
    expect(nextApplicationStatuses("PENDING_STUDENT", "ORG", true)).toEqual([]);
    expect(nextApplicationStatuses("SUBMITTED", "AGENCY", true)).toEqual([]);
    expect(visibleToOrg("PENDING_STUDENT")).toBe(false);
  });
  it("conditional offer conditions: TOPIK or IELTS", () => {
    expect(offerConditionMet({ minTopik: 4 }, { topikLevel: 3 })).toBe(false);
    expect(offerConditionMet({ minTopik: 4 }, { topikLevel: 4 })).toBe(true);
    expect(offerConditionMet({ minTopik: 4, minIelts: 6 }, { topikLevel: 2, ieltsScore: 6.5 })).toBe(true);
    expect(offerConditionMet({}, {})).toBe(true);
  });
  it("offer transitions by side", () => {
    expect(nextOfferStatuses("OPEN", "CANDIDATE")).toEqual(["ACCEPTED", "DECLINED"]);
    expect(nextOfferStatuses("ACCEPTED", "CANDIDATE")).toEqual([]);
    expect(nextOfferStatuses("ACCEPTED", "ORG")).toEqual(["MET", "WITHDRAWN"]);
    expect(nextOfferStatuses("OPEN", "ORG")).toEqual(["WITHDRAWN"]);
  });
  it("partnership: agency requests, university approves", () => {
    expect(nextPartnershipStatuses("REQUESTED", "UNIVERSITY")).toEqual(["ACTIVE", "DECLINED"]);
    expect(nextPartnershipStatuses("REQUESTED", "AGENCY")).toEqual(["ENDED"]);
    expect(nextPartnershipStatuses("DECLINED", "AGENCY")).toEqual(["REQUESTED"]);
    expect(nextPartnershipStatuses("DECLINED", "UNIVERSITY")).toEqual([]);
  });
  it("messages open only after mutual interest", () => {
    expect(canMessage("app", "SUBMITTED")).toBe(false);
    expect(canMessage("app", "SCREENING")).toBe(true);
    expect(canMessage("eng", "REQUESTED")).toBe(false);
    expect(canMessage("eng", "ACCEPTED")).toBe(true);
  });
});

describe("Phase 4: 송출 절차·Pathway", () => {
  it("단계 완료·취소, 출국 시 DEPARTED", () => {
    const a = toggleDeploymentStep({}, "CONTRACT", true, new Date("2026-12-01T00:00:00Z"))!;
    expect(a.steps.CONTRACT).toBe("2026-12-01T00:00:00.000Z");
    expect(a.status).toBe("IN_PROGRESS");
    // 이미 완료된 단계의 시각은 바꾸지 않는다
    expect(toggleDeploymentStep(a.steps, "CONTRACT", true)!.steps.CONTRACT).toBe("2026-12-01T00:00:00.000Z");
    const b = toggleDeploymentStep(a.steps, "DEPARTED", true)!;
    expect(b.status).toBe("DEPARTED");
    expect(deploymentProgress(b.steps)).toBe(2);
    expect(toggleDeploymentStep(b.steps, "DEPARTED", false)!.status).toBe("IN_PROGRESS");
    expect(toggleDeploymentStep({}, "NOPE", true)).toBeNull();
  });

  it("학위 단계 진학: 어학 등록 완료 + TOPIK", () => {
    expect(pathwayNextStep({ minTopik: 3 }, "ACCEPTED", 5)).toEqual({ ready: false, reason: "LANG_NOT_DONE" });
    expect(pathwayNextStep({ minTopik: 3 }, "COMPLETED", 2)).toEqual({ ready: false, reason: "TOPIK" });
    expect(pathwayNextStep({ minTopik: 3 }, "COMPLETED", 3)).toEqual({ ready: true });
    expect(pathwayNextStep({ minTopik: null }, "COMPLETED", null)).toEqual({ ready: true });
  });
});
