// 공고·과정 심사 (AD-02) — 규칙 검사, 순수 함수. AI 검사(lib/ai/moderation.ts)는 이 결과에 더해진다.
// 규칙 검사는 확실한 신호만 잡는다: 후보자에게 돈을 요구하는 문구(취업 공고), 외부 연락처로 빼내기,
// 나이·성별·혼인 같은 차별 조건, 비현실적인 급여. 걸리면 운영자가 최종 판단한다.
import { createHash } from "node:crypto";

export const FLAG_KINDS = ["BROKER_FEE", "E9_OR_BROKER", "DISCRIMINATION", "CONTACT_OFFPLATFORM", "UNREALISTIC", "FALSE_INFO", "OTHER"] as const;
export type FlagKind = (typeof FLAG_KINDS)[number];
export type Risk = "LOW" | "MEDIUM" | "HIGH";
export type Flag = { kind: FlagKind; source: "RULES" | "AI"; risk: Risk; quote?: string; ko?: string; vi?: string; en?: string };

export type ScreenInput = {
  type: "JOB" | "AGENCY_SERVICE" | "UNIV_PROGRAM";
  title: string;
  description: string;
  workCountry?: string;
  salaryMin?: number | null;
  currency?: string | null;
};

const RISK_ORDER: Record<Risk, number> = { LOW: 0, MEDIUM: 1, HIGH: 2 };
export const maxRisk = (flags: { risk: Risk }[]): Risk => flags.reduce<Risk>((m, f) => (RISK_ORDER[f.risk] > RISK_ORDER[m] ? f.risk : m), "LOW");

/** 같은 글은 다시 검사하지 않도록 내용 해시 */
export function screenHash(i: ScreenInput) {
  return createHash("sha1").update(JSON.stringify([i.type, i.title, i.description, i.workCountry ?? "", i.salaryMin ?? null, i.currency ?? ""])).digest("hex");
}

// 후보자에게 돈을 먼저 내라는 문구 — 취업 공고에서는 불법 알선·사기의 대표 신호
const FEE = [
  /보증금|선입금|알선\s*료|소개\s*비|수수료\s*(를|는)?\s*(선|미리|먼저)?\s*(납부|입금|지불)|비자\s*비용\s*(본인|후보자)/,
  /đặt\s*cọc|tiền\s*cọc|phí\s*môi\s*giới|nộp\s*(tiền|phí)\s*trước|phí\s*xuất\s*cảnh|chi\s*phí\s*visa\s*(do\s*)?(ứng\s*viên|người\s*lao\s*động)/i,
  /\bdeposit\b|placement\s*fee|upfront\s*(fee|payment)|broker(age)?\s*fee|pay\s*(a\s*)?fee\s*(to\s*apply|before)/i,
];
// E-9(고용허가제)은 정부 간 경로로만 — 민간 알선을 암시하는 문구
const E9 = [/E-?9\b|고용\s*허가제|EPS\s*(비자|visa)|visa\s*E9|xuất\s*khẩu\s*lao\s*động\s*E9/i];
// 나이·성별·혼인·외모·출신 조건
const DISCRIM = [
  /\d{2}\s*세\s*(이하|미만|까지)|남성\s*만|여성\s*만|남자\s*만|여자\s*만|미혼\s*(자|만)|기혼\s*(자)?\s*(제외|불가)|외모|키\s*\d{3}\s*cm\s*이상|출신\s*(지역|국가)\s*(제한|불가)/,
  /dưới\s*\d{2}\s*tuổi|từ\s*\d{2}\s*(đến|-)\s*\d{2}\s*tuổi|chỉ\s*(tuyển\s*)?(nam|nữ)\b|chưa\s*(lập\s*gia\s*đình|kết\s*hôn)|ngoại\s*hình/i,
  /under\s*\d{2}\s*(years|yrs)|aged?\s*\d{2}\s*(-|to)\s*\d{2}|(male|female|men|women)\s*only|single\s*only|unmarried|good[-\s]*looking|attractive\s*appearance/i,
];
// 플랫폼 밖 연락처로 빼내기 (전화·메신저) — 사기 공고에서 흔함
const CONTACT = [/(\+?84|0)\s?\d{2,3}[\s.-]?\d{3}[\s.-]?\d{3,4}\b|\+?82[\s.-]?1\d[\s.-]?\d{3,4}[\s.-]?\d{4}\b|\b010[\s.-]?\d{4}[\s.-]?\d{4}\b/, /\bzalo\b|kakao\s*(talk|id)?|telegram|wechat|line\s*id|facebook\.com|fb\.com\/|m\.me\//i];

function hit(text: string, patterns: RegExp[]) {
  for (const p of patterns) {
    const m = text.match(p);
    if (m) {
      const i = Math.max(0, (m.index ?? 0) - 20);
      return text.slice(i, (m.index ?? 0) + m[0].length + 20).replace(/\s+/g, " ").trim();
    }
  }
  return null;
}

/** 월급(최소)이 상식 밖으로 높은 취업 공고 — 미끼 공고 신호 */
function unrealisticSalary(i: ScreenInput) {
  if (i.type !== "JOB" || !i.salaryMin) return false;
  const limit: Record<string, number> = { KRW: 15_000_000, VND: 250_000_000, USD: 12_000 };
  return i.currency ? i.salaryMin > (limit[i.currency] ?? Infinity) : false;
}

export function ruleScreen(i: ScreenInput): Flag[] {
  const text = `${i.title}\n${i.description}`;
  const flags: Flag[] = [];
  if (i.type === "JOB") {
    const q = hit(text, FEE);
    if (q) flags.push({ kind: "BROKER_FEE", source: "RULES", risk: "HIGH", quote: q });
    if (i.workCountry === "KR") {
      const e = hit(text, E9);
      if (e) flags.push({ kind: "E9_OR_BROKER", source: "RULES", risk: "MEDIUM", quote: e });
    }
    if (unrealisticSalary(i)) flags.push({ kind: "UNREALISTIC", source: "RULES", risk: "MEDIUM", quote: `${i.salaryMin} ${i.currency}` });
  }
  const d = hit(text, DISCRIM);
  if (d) flags.push({ kind: "DISCRIMINATION", source: "RULES", risk: "MEDIUM", quote: d });
  const c = hit(text, CONTACT);
  if (c) flags.push({ kind: "CONTACT_OFFPLATFORM", source: "RULES", risk: "MEDIUM", quote: c });
  return flags;
}

/** 신고 대상: 기회 3종, 기관, 메시지 스레드(상대방 — 후보자 쪽이면 기관, 기관 쪽이면 후보자) */
export const REPORT_TARGETS = ["JOB", "AGENCY_SERVICE", "UNIV_PROGRAM", "ORG", "THREAD", "REVIEW"] as const;
export type ReportTarget = (typeof REPORT_TARGETS)[number];
export const REPORT_REASONS = ["FRAUD", "BROKER_FEE", "DISCRIMINATION", "FALSE_INFO", "HARASSMENT", "SPAM", "OTHER"] as const;
export const REPORT_ACTIONS = ["NONE", "WARN", "HIDE_OPP", "HIDE_REVIEW", "SUSPEND_ORG", "SUSPEND_USER"] as const;
export type ReportAction = (typeof REPORT_ACTIONS)[number];

/** 신고마다 할 수 있는 처리 */
export function actionsFor(r: { targetType: string; orgId?: string | null; userId?: string | null }): ReportAction[] {
  const out: ReportAction[] = ["NONE", "WARN"];
  if (["JOB", "AGENCY_SERVICE", "UNIV_PROGRAM"].includes(r.targetType)) out.push("HIDE_OPP");
  if (r.targetType === "REVIEW") out.push("HIDE_REVIEW");
  if (r.orgId) out.push("SUSPEND_ORG");
  if (r.userId) out.push("SUSPEND_USER");
  return out;
}
