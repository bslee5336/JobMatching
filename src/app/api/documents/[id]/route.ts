import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { candidateAccess } from "@/lib/video";
import { visibleTo } from "@/lib/domain/documents";
import { documentResponse } from "@/lib/documents";

// 서류 보기: 본인·운영자·위임받은 송출기관은 전부, 지원받은(공유 동의) 기관은 본인이 공유를 켠 서류만
export async function GET(req: Request, ctx: RouteContext<"/api/documents/[id]">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 404 });
  const doc = await db.candidateDocument.findUnique({ where: { id }, include: { candidate: { select: { id: true, userId: true } } } });
  if (!doc) return new Response(null, { status: 404 });
  const access = await candidateAccess(user, doc.candidate);
  if (!access || !visibleTo(access, doc)) return new Response(null, { status: 404 });
  if (access !== "OWNER") await db.auditLog.create({ data: { actorId: user.id, action: "DOCUMENT_VIEWED", target: `CandidateDocument:${doc.id}` } });
  return documentResponse(doc, new URL(req.url).searchParams.get("dl") === "1");
}
