import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { documentResponse } from "@/lib/documents";
import { loadThread } from "@/lib/messages";

// 첨부 파일 보기: 그 대화의 참여자만 (대화가 닫힌 뒤에도 볼 수 있다)
export async function GET(req: Request, ctx: RouteContext<"/api/messages/attachments/[id]">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 404 });
  const a = await db.messageAttachment.findUnique({ where: { id }, include: { message: { select: { applicationId: true, engagementId: true } } } });
  if (!a?.file) return new Response(null, { status: 404 });
  const thread = await loadThread(a.message.applicationId ? "app" : "eng", (a.message.applicationId ?? a.message.engagementId)!, user);
  if (!thread) return new Response(null, { status: 404 });
  return documentResponse({ file: a.file, mime: a.mime, title: a.title }, new URL(req.url).searchParams.get("dl") === "1");
}
