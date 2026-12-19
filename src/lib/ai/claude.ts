import Anthropic from "@anthropic-ai/sdk";

// Claude API 공통 설정. 설계: docs/04-matching-engine.md §6
// - 모델: Claude Opus 5.5 (thinking은 항상 켜져 있고 깊이는 effort로 조절)
// - 서버측 fallback: 안전 분류기가 거절하면 Anthropic이 권장하는 모델로 같은 요청을 다시 실행
// - 서버 전용 코드에서만 import (Next 밖의 평가 스크립트에서도 쓰므로 server-only 표시는 하지 않음)
// - 자격 증명: 환경 변수 ANTHROPIC_API_KEY (.env, 저장소에 넣지 않음)

export const MODEL = "claude-opus-5-5";
export const FALLBACK_BETA = "server-side-fallback-2026-07-01" as const;

export function aiConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

let client: Anthropic | undefined;
export function claude() {
  // 재시도 2회(SDK 기본), 요청 타임아웃 3분
  client ??= new Anthropic({ timeout: 180_000 });
  return client;
}

/** 로그에 남길 오류 설명 (메시지 문자열로 분기하지 않고 SDK 오류 타입으로 구분) */
export function describeError(e: unknown) {
  if (e instanceof Anthropic.AuthenticationError) return "authentication failed (check ANTHROPIC_API_KEY)";
  if (e instanceof Anthropic.RateLimitError) return "rate limited";
  if (e instanceof Anthropic.APIError) return `api error ${e.status ?? ""}: ${e.message}`;
  return e instanceof Error ? e.message : String(e);
}
