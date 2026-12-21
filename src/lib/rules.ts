import "server-only";
import { db } from "@/lib/db";
import { DEFAULT_POLICY, parsePolicy, type RulePolicy } from "@/lib/domain/rulePolicy";

// 운영 중인 적격성 정책 (AD-03). 판정은 요청마다 많이 일어나므로 메모리에 두고
// 저장할 때와 60초마다 다시 읽는다 (서버는 프로세스 하나 — 저장 즉시 반영).

let current: RulePolicy = DEFAULT_POLICY;
let version = 0;
let loadedAt = 0;
let loading: Promise<void> | null = null;

async function load() {
  try {
    const row = await db.rulePolicy.findFirst({ where: { active: true }, orderBy: { version: "desc" } });
    current = row ? parsePolicy(row.params) : DEFAULT_POLICY;
    version = row?.version ?? 0;
  } catch (e) {
    console.error("[rules] load failed, keeping previous policy", e instanceof Error ? e.message : e);
  }
  loadedAt = Date.now();
}

/** 최신 정책을 읽어 둔다 (요청 처리 앞에서 await). 60초 안이면 다시 읽지 않는다 */
export async function ensurePolicy(force = false) {
  if (!force && Date.now() - loadedAt < 60_000) return;
  loading ??= load().finally(() => (loading = null));
  await loading;
}

/** 지금 정책 (동기). 처음 읽기 전에는 기본값 */
export function policy(): RulePolicy {
  if (Date.now() - loadedAt > 60_000) void ensurePolicy();
  return current;
}

export const policyVersion = () => version;
