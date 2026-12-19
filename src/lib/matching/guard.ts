// 검증(Guard) — 순수 함수. 설계: docs/04-matching-engine.md §3-⑤
// AI가 낸 순위·이유를 저장 전에 코드로 검사한다.
// 1) 입력 목록에 없는 기회(또는 후보자)는 버린다 — INELIGIBLE은 애초에 입력에 없으므로 절대 노출되지 않는다
// 2) 이유가 참조한 필드가 화이트리스트에 있고 실제 값이 있어야 한다
// 3) 이유에 나온 숫자는 그 필드의 후보자 값이나 관련 요건 값(또는 맞는 단위 환산값)이어야 한다
// 4) 나이·성별·출신 등 차별 표현이 있으면 버린다
// 5) 보완 행동(gap action)은 규칙 엔진이 실제로 지적한 항목에만 붙인다

import { CANDIDATE_FIELDS, hasValue, LANGS, type CandidateAiFacts, type CandidateField, type GapAction, type Reason } from "./features";

export type AiRanking = { id: string; score: number; reasons: Reason[]; gapActions: GapAction[] };

export type GuardItem = {
  /** AI 입력에 들어간 기회(또는 후보자) id */
  id: string;
  facts: CandidateAiFacts;
  /** 기회 쪽 데이터 (숫자 대조용) */
  opp: unknown;
  /** 규칙 엔진이 지적한 규칙 코드 */
  openRuleCodes: string[];
};

export type GuardResult = { rankings: AiRanking[]; checked: number; dropped: number; notes: string[] };

const FORBIDDEN: RegExp[] = [
  /나이|연령|\d+\s*세(?![대기])|성별|남성|여성|남자|여자|종교|국적|출신|외모|결혼|임신|혼인/,
  /tuổi|giới tính|nam giới|nữ giới|tôn giáo|quốc tịch|quê quán|ngoại hình|kết hôn|mang thai|độc thân/i,
  /\b(age|aged|years old|gender|male|female|religio\w*|nationality|ethnic\w*|marital|married|pregnan\w*|appearance|race)\b/i,
];

export function hasForbiddenTerm(text: string) {
  return FORBIDDEN.some((re) => re.test(text));
}

/** 문장 속 숫자 (천 단위 구분자 제거) */
export function numbersIn(text: string): number[] {
  return (text.match(/\d+(?:[.,]\d+)*/g) ?? [])
    .map((s) => (/^\d{1,3}(,\d{3})+$/.test(s) || /^\d{1,3}(\.\d{3}){2,}$/.test(s) ? s.replace(/[.,]/g, "") : s.replace(",", ".")))
    .map(Number)
    .filter((n) => Number.isFinite(n));
}

type Conv = "raw" | "months" | "money";

function addConverted(set: Set<number>, v: number, conv: Conv) {
  const add = (n: number) => {
    if (!Number.isFinite(n)) return;
    set.add(n);
    set.add(Math.round(n * 10) / 10);
  };
  add(v);
  if (conv === "months") {
    add(v / 12); // 개월 → 년
    add(Math.floor(v / 12));
    add(Math.ceil(v / 12));
  }
  if (conv === "money") {
    add(v / 10_000); // 원 → 만원
    add(v / 1_000_000); // 동 → triệu, 원 → 백만
    add(v / 1000);
  }
}

function collect(set: Set<number>, v: unknown, conv: Conv) {
  if (v == null) return;
  if (typeof v === "number") addConverted(set, v, conv);
  else if (typeof v === "string") numbersIn(v).forEach((n) => addConverted(set, n, conv));
  else if (Array.isArray(v)) v.forEach((x) => collect(set, x, conv));
  else if (typeof v === "object") Object.values(v as Record<string, unknown>).forEach((x) => collect(set, x, conv));
}

/** 이유 필드별로 인용할 수 있는 기회 쪽 값과 단위 환산 방식 */
const RELATED: Partial<Record<CandidateField, { keys: string[]; conv: Conv }>> = {
  "language.topik": { keys: ["minTopik"], conv: "raw" },
  "language.ielts": { keys: ["minIelts"], conv: "raw" },
  "experience.months": { keys: ["minExperienceMonths"], conv: "months" },
  "study.fundsUsd": { keys: ["minFundsUsd", "tuitionKrwPerSem"], conv: "money" },
  "study.gpa": { keys: ["minGpa"], conv: "raw" },
  "pref.minSalary": { keys: ["salaryMin", "salaryMax", "feeAmount"], conv: "money" },
};

/**
 * 이유 하나에 쓸 수 있는 숫자: 그 필드의 후보자 값 + 관련된 기회 요건 (필드에 맞는 단위 환산만).
 * 수치 필드가 아닌 이유(기술·목표·자기소개 등)는 후보자 필드 값과 기회 제목·비자 코드의 숫자만 허용한다.
 */
export function allowedNumbersFor(field: CandidateField, facts: CandidateAiFacts, opp: unknown): Set<number> {
  const set = new Set<number>();
  const rel = RELATED[field];
  collect(set, facts[field], rel?.conv ?? "raw");
  const o = (opp ?? {}) as Record<string, unknown>;
  if (rel) rel.keys.forEach((k) => collect(set, o[k], rel.conv));
  else ["title", "visaTypes", "intake", "level"].forEach((k) => collect(set, o[k], "raw"));
  return set;
}

function reasonOk(r: Reason, facts: CandidateAiFacts, opp: unknown): string | null {
  if (!(CANDIDATE_FIELDS as readonly string[]).includes(r.field)) return `unknown field ${r.field}`;
  if (!hasValue(facts[r.field as CandidateField])) return `empty field ${r.field}`;
  const allowed = allowedNumbersFor(r.field, facts, opp);
  for (const l of LANGS) {
    const text = r[l];
    if (typeof text !== "string" || !text.trim()) return `missing ${l}`;
    if (text.length > 240) return `too long ${l}`;
    if (hasForbiddenTerm(text)) return `forbidden term (${l})`;
    const bad = numbersIn(text).find((n) => !allowed.has(n) && !allowed.has(Math.round(n * 10) / 10));
    if (bad !== undefined) return `number ${bad} not in input (${l})`;
  }
  return null;
}

export function guardRankings(raw: AiRanking[], items: GuardItem[], maxReasons = 3): GuardResult {
  const byId = new Map(items.map((i) => [i.id, i]));
  const seen = new Set<string>();
  const notes: string[] = [];
  let checked = 0;
  let dropped = 0;
  const rankings: AiRanking[] = [];

  for (const r of raw) {
    const item = byId.get(r.id);
    if (!item || seen.has(r.id)) {
      notes.push(`drop ranking ${r.id}: ${item ? "duplicate" : "not in input"}`);
      continue;
    }
    seen.add(r.id);
    const reasons: Reason[] = [];
    for (const reason of r.reasons ?? []) {
      checked++;
      const why = reasonOk(reason, item.facts, item.opp);
      if (why || reasons.length >= maxReasons) {
        dropped++;
        notes.push(`drop reason ${r.id}/${reason.field}: ${why ?? "over limit"}`);
      } else reasons.push(reason);
    }
    const open = new Set(item.openRuleCodes);
    const gapActions: GapAction[] = [];
    for (const g of r.gapActions ?? []) {
      checked++;
      const text = LANGS.map((l) => g[l] ?? "").join(" ");
      if (!open.has(g.ruleId) || gapActions.some((x) => x.ruleId === g.ruleId) || hasForbiddenTerm(text) || LANGS.some((l) => !g[l]?.trim())) {
        dropped++;
        notes.push(`drop gap ${r.id}/${g.ruleId}`);
      } else gapActions.push(g);
    }
    const score = Math.max(0, Math.min(100, Math.round(Number.isFinite(r.score) ? r.score : 0)));
    rankings.push({ id: r.id, score, reasons, gapActions });
  }
  return { rankings, checked, dropped, notes };
}

/** 이유 검증 통과율 (품질 지표 §8, 목표 ≥ 95%) */
export const passRate = (g: Pick<GuardResult, "checked" | "dropped">) => (g.checked === 0 ? 1 : (g.checked - g.dropped) / g.checked);
