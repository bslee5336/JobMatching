import type { Instrumentation } from "next";

// 서버 오류를 ErrorLog에 모은다 (운영자 화면 /admin/system, 새 오류는 운영자 알림)
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  const digest = typeof err === "object" && err !== null && "digest" in err ? String((err as { digest: unknown }).digest) : undefined;
  // 쿼리 문자열에는 개인정보가 있을 수 있으므로 경로만 남긴다
  const path = request.path.split("?")[0];
  try {
    const { recordError } = await import("@/lib/ops");
    await recordError("REQUEST", message, { path, route: `${context.routeType}:${context.routePath}`, digest });
  } catch (e) {
    console.error("[instrumentation] could not record error", e instanceof Error ? e.message : e);
  }
};

// 서버 시작 때 적격성 정책(AD-03)을 읽어 둔다
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { ensurePolicy } = await import("@/lib/rules");
    await ensurePolicy(true);
  } catch (e) {
    console.error("[instrumentation] could not load rule policy", e instanceof Error ? e.message : e);
  }
}
