// AI 비용 추정 (AD-04 비용 화면) — 순수 함수. 가격은 USD / 100만 토큰 (공개 표준 단가, 바뀌면 여기만 고친다)
export const PRICES: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  "claude-opus-5": { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  "claude-opus-4-8": { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};

export type UsageRow = { model: string | null; inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number };

/** 모델 이름이 표에 없으면(대체 모델 등) 기본 모델 단가로 어림한다 — known=false */
export function costUsd(r: UsageRow): { usd: number; known: boolean } {
  const key = Object.keys(PRICES).find((k) => r.model === k || r.model?.startsWith(`${k}-`));
  const p = PRICES[key ?? "claude-opus-5-5"];
  const usd = (r.inputTokens * p.input + r.outputTokens * p.output + r.cacheReadTokens * p.cacheRead + r.cacheWriteTokens * p.cacheWrite) / 1_000_000;
  return { usd, known: !!key || !r.model };
}

export function summarizeCost<T extends UsageRow & { kind: string; startedAt: Date }>(rows: T[]) {
  const byKind = new Map<string, { kind: string; runs: number; input: number; output: number; usd: number }>();
  const byDay = new Map<string, number>();
  let total = 0;
  let unknown = false;
  for (const r of rows) {
    const c = costUsd(r);
    unknown ||= !c.known;
    total += c.usd;
    const k = byKind.get(r.kind) ?? { kind: r.kind, runs: 0, input: 0, output: 0, usd: 0 };
    k.runs++;
    k.input += r.inputTokens + r.cacheReadTokens + r.cacheWriteTokens;
    k.output += r.outputTokens;
    k.usd += c.usd;
    byKind.set(r.kind, k);
    const day = r.startedAt.toISOString().slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + c.usd);
  }
  return { total, unknown, kinds: [...byKind.values()].sort((a, b) => b.usd - a.usd), days: [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)) };
}
