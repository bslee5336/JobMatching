// 자체 한국어 레벨 테스트 규칙 (CA-04) — 순수 함수. 문항은 lib/leveltest/bank.ts (서버 전용)
// 결과는 참고용: 시험 종류를 INTERNAL로 저장하므로 TOPIK 요건 판정에 쓰이지 않는다.

export const INTERNAL_TEST = "INTERNAL";
export const LEVELS = 6;
export const PER_LEVEL = 4;
export const PASS_PER_LEVEL = 3;
export const TEST_MINUTES = 25;
/** 마감 직후 제출의 전송 지연 허용 */
export const GRACE_MS = 60_000;
/** 다시 볼 수 있을 때까지: 끝까지 본 경우 7일, 시간 초과·중단은 1일 */
export const RETRY_DONE_DAYS = 7;
export const RETRY_EXPIRED_DAYS = 1;

type Rnd = () => number;

export function shuffle<T>(arr: readonly T[], rnd: Rnd = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 급수별 PER_LEVEL개를 고른다 (쉬운 급수부터). 지난 시험에 나온 문항은 되도록 피한다 */
export function drawItems(bank: readonly { id: string; level: number }[], seen: readonly string[] = [], rnd: Rnd = Math.random): string[] {
  const used = new Set(seen);
  const out: string[] = [];
  for (let lv = 1; lv <= LEVELS; lv++) {
    const all = shuffle(bank.filter((i) => i.level === lv), rnd);
    out.push(...[...all.filter((i) => !used.has(i.id)), ...all.filter((i) => used.has(i.id))].slice(0, PER_LEVEL).map((i) => i.id));
  }
  return out;
}

/** 시험·문항마다 고정된 보기 순서. order[화면 위치] = 원래 보기 번호 (0이 정답) */
export function optionOrder(testId: string, itemId: string): number[] {
  let h = 2166136261;
  for (const ch of `${testId}:${itemId}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  // mulberry32
  const rnd = () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return shuffle([0, 1, 2, 3], rnd);
}

/** answers: 문항 id → 고른 화면 위치(0~3). 안 푼 문항은 틀린 것으로 본다 */
export function grade(testId: string, items: readonly { id: string; level: number }[], answers: Record<string, number>) {
  const correct = Array.from({ length: LEVELS }, () => 0);
  for (const it of items) {
    const pos = answers[it.id];
    if (pos !== undefined && optionOrder(testId, it.id)[pos] === 0) correct[it.level - 1]++;
  }
  return { correct, level: levelOf(correct) };
}

/** 1급부터 이어서 통과한 가장 높은 급수. 1급을 통과하지 못하면 0 */
export function levelOf(correct: readonly number[]) {
  let level = 0;
  for (const c of correct) {
    if (c < PASS_PER_LEVEL) break;
    level++;
  }
  return level;
}

/** 다음 시험을 볼 수 있는 시각 (지금 볼 수 있으면 null) */
export function nextAttemptAt(last: { status: string; startedAt: Date } | null, now = new Date()): Date | null {
  if (!last || last.status === "IN_PROGRESS") return null;
  const at = new Date(last.startedAt.getTime() + (last.status === "DONE" ? RETRY_DONE_DAYS : RETRY_EXPIRED_DAYS) * 86400_000);
  return at > now ? at : null;
}
