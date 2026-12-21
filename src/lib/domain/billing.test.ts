import { describe, expect, it } from "vitest";
import { billingCurrency, effectivePlan, extendPlan, feeTrigger, invoiceNumber, leadFee, limitsOf, nextInvoiceStatuses, placementFee, planPrice, recruitFee } from "./billing";

const day = 86_400_000;
const now = new Date("2026-12-21T00:00:00Z");

describe("요금제", () => {
  it("기간이 지나면 FREE", () => {
    expect(effectivePlan({ plan: "PRO", planUntil: new Date(now.getTime() + day) }, now)).toBe("PRO");
    expect(effectivePlan({ plan: "PRO", planUntil: new Date(now.getTime() - day) }, now)).toBe("FREE");
    expect(effectivePlan({ plan: "PRO", planUntil: null }, now)).toBe("FREE");
    expect(effectivePlan({ plan: "WEIRD", planUntil: new Date(now.getTime() + day) }, now)).toBe("FREE");
    expect(limitsOf({ plan: "FREE", planUntil: null }, now).aiTools).toBe(false);
  });

  it("연간 결제는 10개월 요금", () => {
    expect(planPrice("BASIC", 1, "KRW")).toBe(290_000);
    expect(planPrice("BASIC", 12, "KRW")).toBe(2_900_000);
    expect(planPrice("PRO", 12, "VND")).toBe(135_000_000);
    expect(billingCurrency("KR")).toBe("KRW");
    expect(billingCurrency("VN")).toBe("VND");
    expect(billingCurrency("JP")).toBe("USD");
  });

  it("같은 요금제는 남은 기간 뒤에 연장, 다른 요금제는 오늘부터", () => {
    const until = new Date(now.getTime() + 10 * day);
    expect(extendPlan({ plan: "BASIC", planUntil: until }, "BASIC", 1, now).planUntil.getTime()).toBe(until.getTime() + 30 * day);
    expect(extendPlan({ plan: "BASIC", planUntil: until }, "PRO", 1, now).planUntil.getTime()).toBe(now.getTime() + 30 * day);
    expect(extendPlan({ plan: "BASIC", planUntil: new Date(now.getTime() - day) }, "BASIC", 12, now).planUntil.getTime()).toBe(now.getTime() + 360 * day);
  });
});

describe("수수료", () => {
  it("채용 확정 = 최소 월급 × 12 × 7%", () => {
    const q = placementFee({ title: "용접공", salaryMin: 2_500_000, currency: "KRW" });
    expect(q.amount).toBe(2_100_000);
    expect(q.basis.base).toBe(30_000_000);
    expect(placementFee({ title: "x", salaryMin: 15_000_000, currency: "VND" }).amount).toBe(12_600_000);
  });

  it("대학 모집 수수료 = 학기 등록금 10%, 유학원 리드는 정액", () => {
    expect(recruitFee({ title: "어학연수", tuitionKrwPerSem: 1_650_000 }).amount).toBe(165_000);
    expect(leadFee({ title: "상담" }, "VN")).toMatchObject({ amount: 1_000_000, currency: "VND" });
  });

  it("수수료가 생기는 전이", () => {
    expect(feeTrigger("APP_JOB", "ACCEPTED")).toBe("PLACEMENT");
    expect(feeTrigger("APP_JOB", "COMPLETED")).toBeNull();
    expect(feeTrigger("APP_PROGRAM", "COMPLETED")).toBe("RECRUIT");
    expect(feeTrigger("APP_PROGRAM", "COMPLETED", true)).toBeNull();
    expect(feeTrigger("ENG", "CONTRACTED")).toBe("LEAD");
    expect(feeTrigger("ENG", "ACCEPTED")).toBeNull();
  });
});

describe("청구서", () => {
  it("번호 형식", () => {
    expect(invoiceNumber(now, () => 0)).toBe("KB-202612-AAAAAA");
    expect(invoiceNumber(now)).toMatch(/^KB-202612-[A-HJ-NP-Z2-9]{6}$/);
  });

  it("발행 상태에서만 바뀐다. 기관은 구독 청구서만 취소", () => {
    expect(nextInvoiceStatuses("ISSUED", "ADMIN", "FEES")).toEqual(["PAID", "VOID"]);
    expect(nextInvoiceStatuses("ISSUED", "ORG", "SUBSCRIPTION")).toEqual(["VOID"]);
    expect(nextInvoiceStatuses("ISSUED", "ORG", "FEES")).toEqual([]);
    expect(nextInvoiceStatuses("PAID", "ADMIN", "FEES")).toEqual([]);
  });
});
