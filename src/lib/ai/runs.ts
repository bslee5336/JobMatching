import "server-only";
import { db } from "@/lib/db";

// AI 호출 기록 (비용·품질 모니터링, docs/04 §8)

export type RunKind = "RERANK_CANDIDATE" | "RERANK_ORG" | "EXTRACT_PROFILE" | "CHAT" | "TRANSLATE" | "DRAFT_POSTING" | "VIDEO_SUMMARY" | "MODERATION" | "RESEARCH";
export type RunStatus = "OK" | "FALLBACK_RULES" | "REFUSED" | "ERROR" | "SKIPPED";

type Usage = { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };

export async function startRun(kind: RunKind, subjectId: string) {
  return db.aiRun.create({ data: { kind, subjectId, status: "SKIPPED" } });
}

export async function finishRun(
  id: string,
  data: { status: RunStatus; model?: string | null; usage?: Usage | null; guardChecked?: number; guardDropped?: number; error?: string | null },
) {
  const u = data.usage ?? {};
  await db.aiRun.update({
    where: { id },
    data: {
      status: data.status,
      model: data.model ?? null,
      inputTokens: u.input_tokens ?? 0,
      outputTokens: u.output_tokens ?? 0,
      cacheReadTokens: u.cache_read_input_tokens ?? 0,
      cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
      guardChecked: data.guardChecked ?? 0,
      guardDropped: data.guardDropped ?? 0,
      error: data.error ? data.error.slice(0, 500) : null,
      finishedAt: new Date(),
    },
  });
}

