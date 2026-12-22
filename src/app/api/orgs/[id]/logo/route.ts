import { readFile } from "node:fs/promises";
import { db } from "@/lib/db";
import { docPath } from "@/lib/documents";

// 인증된 기관의 공개 로고. 주소의 ?v=는 파일이 바뀌면 달라지므로 오래 캐시해도 된다
export async function GET(_req: Request, ctx: RouteContext<"/api/orgs/[id]/logo">) {
  const { id } = await ctx.params;
  const org = await db.organization.findFirst({ where: { id, verifyStatus: "VERIFIED" }, select: { logoFile: true } });
  const p = org?.logoFile ? docPath(org.logoFile) : null;
  const body = p && !p.endsWith(".pdf") ? await readFile(p).catch(() => null) : null;
  if (!p || !body) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(body), {
    headers: { "Content-Type": p.endsWith(".png") ? "image/png" : "image/jpeg", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" },
  });
}
