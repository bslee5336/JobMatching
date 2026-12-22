import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { getMyOrg } from "@/lib/auth/org";
import { documentResponse } from "@/lib/documents";

// 기관 인증 서류 보기: 그 기관 구성원과 운영자만 (운영자 열람은 감사 기록)
export async function GET(req: Request, ctx: RouteContext<"/api/org-documents/[id]">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  if (!user || user.role === "CANDIDATE") return new Response(null, { status: 404 });
  const doc = await db.orgDocument.findUnique({ where: { id } });
  if (!doc) return new Response(null, { status: 404 });
  if (user.role !== "ADMIN" && (await getMyOrg(user.id))?.id !== doc.orgId) return new Response(null, { status: 404 });
  if (user.role === "ADMIN") await db.auditLog.create({ data: { actorId: user.id, action: "ORG_DOCUMENT_VIEWED", target: `OrgDocument:${doc.id}` } });
  return documentResponse(doc, new URL(req.url).searchParams.get("dl") === "1");
}
