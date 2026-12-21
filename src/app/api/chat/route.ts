import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { aiConfigured } from "@/lib/ai/claude";
import { hasAiConsent } from "@/lib/matching/engine";
import { ensureConversation, runChatTurn, type ChatEvent, type Persona } from "@/lib/chat/agent";
import { getMyOrg } from "@/lib/auth/org";
import { isLocale } from "@/lib/i18n/config";
import { aiToolsAllowed } from "@/lib/billing";

// 상담 챗봇 스트리밍 API. 응답은 NDJSON (한 줄에 이벤트 하나).
export async function POST(req: Request) {
  // 같은 사이트에서 온 요청만 받는다 (세션 쿠키는 SameSite=Lax, 여기서 한 번 더 확인)
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) return Response.json({ error: "forbidden" }, { status: 403 });

  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "forbidden" }, { status: 403 });

  // 역할별 도우미: 후보자 상담(AI 동의 필요) · 기업·대학(AI-05) · 유학원(AI-11, 인증 기관만)
  let persona: Persona;
  let candidateId = "";
  let orgId = "";
  if (user.role === "CANDIDATE") {
    if (!aiConfigured()) return Response.json({ error: "unavailable" }, { status: 503 });
    if (!(await hasAiConsent(user.id))) return Response.json({ error: "consent" }, { status: 403 });
    const profile = await db.candidateProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!profile) return Response.json({ error: "noProfile" }, { status: 400 });
    persona = "CANDIDATE_ADVISOR";
    candidateId = profile.id;
  } else if (user.role === "ORG_MEMBER") {
    const org = await getMyOrg(user.id);
    if (!org || org.verifyStatus !== "VERIFIED") return Response.json({ error: "forbidden" }, { status: 403 });
    if (org.type === "STUDY_AGENCY") persona = "AGENCY_ASSISTANT";
    else if (org.type === "COMPANY" || org.type === "UNIVERSITY") persona = "ORG_ASSISTANT";
    else return Response.json({ error: "forbidden" }, { status: 403 });
    if (!aiConfigured()) return Response.json({ error: "unavailable" }, { status: 503 });
    if (!aiToolsAllowed(org)) return Response.json({ error: "planRequired" }, { status: 402 });
    orgId = org.id;
  } else {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as { message?: unknown; conversationId?: unknown; lang?: unknown } | null;
  const message = typeof body?.message === "string" ? body.message.trim().slice(0, 2000) : "";
  if (!message) return Response.json({ error: "empty" }, { status: 400 });
  const locale = typeof body?.lang === "string" && isLocale(body.lang) ? body.lang : user.locale;
  const conv = await ensureConversation(user.id, persona, locale, typeof body?.conversationId === "string" ? body.conversationId : null, message);
  const proto = req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: ChatEvent) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      emit({ t: "conv", id: conv.id });
      await runChatTurn(persona, { userId: user.id, candidateId, orgId, locale, conversationId: conv.id, baseUrl: `${proto}://${host}` }, message, emit);
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
