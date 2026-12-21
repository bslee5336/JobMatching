// 요금제·수수료 규칙 — 순수 함수 (docs/01 §6 수익 모델).
// 금액은 서비스 오픈 전 확정할 '안'이다 (docs/05 §6-1 유료직업소개 규정 검토). 후보자에게는 받지 않는다.

export const PLANS = ["FREE", "BASIC", "PRO"] as const;
export type Plan = (typeof PLANS)[number];
export const PAID_PLANS = ["BASIC", "PRO"] as const;
export type PaidPlan = (typeof PAID_PLANS)[number];

export type PlanLimits = {
  /** 동시에 게시(OPEN)할 수 있는 공고·과정·서비스·Pathway 수 */
  openOpportunities: number;
  /** 송출기관이 대리 등록·관리할 수 있는 근로자 수 */
  workers: number;
  /** AI 공고 작성 도우미·기관 AI 도우미 */
  aiTools: boolean;
  /** 기회 목록 상단 노출 + 추천 기관 배지 */
  featured: boolean;
};

export const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  FREE: { openOpportunities: 2, workers: 10, aiTools: false, featured: false },
  BASIC: { openOpportunities: 10, workers: 100, aiTools: true, featured: false },
  PRO: { openOpportunities: 50, workers: 1000, aiTools: true, featured: true },
};

export const BILLING_CURRENCIES = ["KRW", "VND", "USD"] as const;
export type BillingCurrency = (typeof BILLING_CURRENCIES)[number];

/** 월 요금 (부가세 별도) */
export const PLAN_MONTHLY: Record<PaidPlan, Record<BillingCurrency, number>> = {
  BASIC: { KRW: 290_000, VND: 5_000_000, USD: 220 },
  PRO: { KRW: 790_000, VND: 13_500_000, USD: 590 },
};

export const BILLING_PERIODS = [1, 12] as const;

/** 기관 소재국 → 청구 통화 */
export const billingCurrency = (country: string): BillingCurrency => (country === "KR" ? "KRW" : country === "VN" ? "VND" : "USD");

/** 연간 결제는 2개월 할인 (10개월 요금) */
export function planPrice(plan: PaidPlan, months: number, currency: BillingCurrency) {
  const monthly = PLAN_MONTHLY[plan][currency];
  return months >= 12 ? monthly * 10 * Math.floor(months / 12) + monthly * (months % 12) : monthly * months;
}

/** 지금 적용되는 요금제: 기간이 지났으면 FREE */
export function effectivePlan(org: { plan: string; planUntil: Date | null }, now = new Date()): Plan {
  if (org.plan === "FREE" || !(PLANS as readonly string[]).includes(org.plan)) return "FREE";
  return org.planUntil && org.planUntil.getTime() > now.getTime() ? (org.plan as Plan) : "FREE";
}

export const limitsOf = (org: { plan: string; planUntil: Date | null }, now = new Date()) => PLAN_LIMITS[effectivePlan(org, now)];

/**
 * 입금 확인 후 새 이용 기간. 같은 요금제를 연장하면 남은 기간 뒤에 붙이고,
 * 요금제를 바꾸면 오늘부터 새로 시작한다. 월은 30일로 계산한다.
 */
export function extendPlan(org: { plan: string; planUntil: Date | null }, plan: PaidPlan, months: number, now = new Date()) {
  const current = effectivePlan(org, now);
  const start = current === plan && org.planUntil ? org.planUntil : now;
  return { plan, planUntil: new Date(start.getTime() + months * 30 * 86_400_000) };
}

// ───────── 수수료 ─────────

export const FEE_KINDS = ["PLACEMENT", "LEAD", "RECRUIT"] as const;
export type FeeKind = (typeof FEE_KINDS)[number];

/** 기업 채용 확정(ACCEPTED): 최소 월급 × 12 의 7% */
export const PLACEMENT_RATE = 0.07;
/** 대학 직접 지원 등록 확정(COMPLETED): 학기 등록금의 10% (유학원 경유 지원은 제외 — 유학원이 대학과 별도 계약) */
export const RECRUIT_RATE = 0.1;
/** 유학원 상담 계약(CONTRACTED) 1건당 리드 수수료 */
export const LEAD_FEE: Record<BillingCurrency, number> = { KRW: 50_000, VND: 1_000_000, USD: 40 };

export type FeeQuote = { kind: FeeKind; amount: number; currency: string; basis: { rate?: number; base?: number; title: string } };

const round = (n: number, currency: string) => (currency === "USD" ? Math.round(n) : currency === "VND" ? Math.round(n / 1000) * 1000 : Math.round(n / 100) * 100);

export function placementFee(job: { title: string; salaryMin: number; currency: string }): FeeQuote {
  const base = job.salaryMin * 12;
  return { kind: "PLACEMENT", amount: round(base * PLACEMENT_RATE, job.currency), currency: job.currency, basis: { rate: PLACEMENT_RATE, base, title: job.title } };
}

export function recruitFee(program: { title: string; tuitionKrwPerSem: number }): FeeQuote {
  const base = program.tuitionKrwPerSem;
  return { kind: "RECRUIT", amount: round(base * RECRUIT_RATE, "KRW"), currency: "KRW", basis: { rate: RECRUIT_RATE, base, title: program.title } };
}

export function leadFee(service: { title: string }, agencyCountry: string): FeeQuote {
  const currency = billingCurrency(agencyCountry);
  return { kind: "LEAD", amount: LEAD_FEE[currency], currency, basis: { title: service.title } };
}

/**
 * 상태 전이가 수수료를 만드는지. 후보자 본인의 행동이 계기여도 수수료는 기관에 붙는다.
 * - JOB: → ACCEPTED (채용 확정)
 * - UNIV_PROGRAM: → COMPLETED, 유학원 대행이 아닌 직접 지원만
 * - 유학원 상담: → CONTRACTED
 */
export function feeTrigger(kind: "APP_JOB" | "APP_PROGRAM" | "ENG", to: string, viaAgency = false): FeeKind | null {
  if (kind === "APP_JOB" && to === "ACCEPTED") return "PLACEMENT";
  if (kind === "APP_PROGRAM" && to === "COMPLETED" && !viaAgency) return "RECRUIT";
  if (kind === "ENG" && to === "CONTRACTED") return "LEAD";
  return null;
}

/** 청구서 번호: KB-YYYYMM-XXXXXX (송금 메모용, 혼동 문자 제외) */
export function invoiceNumber(now = new Date(), rand: () => number = Math.random) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let tail = "";
  for (let i = 0; i < 6; i++) tail += alphabet[Math.floor(rand() * alphabet.length)];
  const ym = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  return `KB-${ym}-${tail}`;
}

/** 청구서 상태 전이: 운영자만 PAID·VOID로 바꾼다. 기관은 발행된 구독 청구서를 취소(VOID)할 수 있다. */
export function nextInvoiceStatuses(status: string, actor: "ADMIN" | "ORG", kind: string): string[] {
  if (status !== "ISSUED") return [];
  if (actor === "ADMIN") return ["PAID", "VOID"];
  return kind === "SUBSCRIPTION" ? ["VOID"] : [];
}
