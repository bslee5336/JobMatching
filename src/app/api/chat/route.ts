import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { aiConfigured } from "@/lib/ai/claude";
import { hasAiConsent } from "@/lib/matching/engine";
import { ensureConversation, runAdvisorTurn, type ChatEvent } from "@/lib/chat/agent";
import { isLocale } from "@/lib/i18n/config";

// 상담 챗봇 스트리밍 API. 응답은 NDJSON (한 줄에 이벤트 하나).
export async function POST(req: Request) {
  // 같은 사이트에서 온 요청만 받는다 (세션 쿠키는 SameSite=Lax, 여기서 한 번 더 확인)
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) return Response.json({ error: "forbidden" }, { status: 403 });

  const user = await getCurrentUser();
  if (!user || user.role !== "CANDIDATE") return Response.json({ error: "forbidden" }, { status: 403 });
  if (!aiConfigured()) return Response.json({ error: "unavailable" }, { status: 503 });
  if (!(await hasAiConsent(user.id))) return Response.json({ error: "consent" }, { status: 403 });
  const profile = await db.candidateProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
  if (!profile) return Response.json({ error: "noProfile" }, { status: 400 });

  const body = (await req.json().catch(() => null)) as { message?: unknown; conversationId?: unknown; lang?: unknown } | null;
  const message = typeof body?.message === "string" ? body.message.trim().slice(0, 2000) : "";
  if (!message) return Response.json({ error: "empty" }, { status: 400 });
  const locale = typeof body?.lang === "string" && isLocale(body.lang) ? body.lang : user.locale;
  const conv = await ensureConversation(user.id, locale, typeof body?.conversationId === "string" ? body.conversationId : null, message);
  const proto = req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: ChatEvent) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      emit({ t: "conv", id: conv.id });
      await runAdvisorTurn({ userId: user.id, candidateId: profile.id, locale, conversationId: conv.id, baseUrl: `${proto}://${host}` }, message, emit);
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
