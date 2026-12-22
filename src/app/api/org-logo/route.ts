import { db } from "@/lib/db";
import { currentOrgMember, orgRole } from "@/lib/auth/org";
import { sniffDocument } from "@/lib/domain/documents";
import { LOGO_MAX_BYTES } from "@/lib/domain/orgProfile";
import { removeDocumentFile, writeDocumentFile } from "@/lib/documents";
import { allow } from "@/lib/ratelimit";

// 기관 로고 올리기 (대표). PNG·JPG, 최대 1MB
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host || !URL.canParse(origin) || new URL(origin).host !== host) return Response.json({ error: "forbidden" }, { status: 403 });
  const me = await currentOrgMember();
  if (!me || (await orgRole(me.user.id, me.org.id)) !== "OWNER" || me.org.verifyStatus === "SUSPENDED") return Response.json({ error: "forbidden" }, { status: 403 });
  if (!(await allow(`logo:${me.org.id}`, 20, 3600))) return Response.json({ error: "rate" }, { status: 429 });
  if (Number(req.headers.get("content-length") ?? "0") > LOGO_MAX_BYTES) return Response.json({ error: "tooLarge" }, { status: 413 });
  const body = Buffer.from(await req.arrayBuffer());
  if (body.length > LOGO_MAX_BYTES) return Response.json({ error: "tooLarge" }, { status: 413 });
  const fmt = sniffDocument(body.subarray(0, 16));
  if (!fmt || fmt.ext === "pdf") return Response.json({ error: "format" }, { status: 415 });
  const file = await writeDocumentFile(me.org.id, fmt, body);
  await db.organization.update({ where: { id: me.org.id }, data: { logoFile: file } });
  if (me.org.logoFile) await removeDocumentFile(me.org.logoFile);
  return Response.json({ ok: true });
}
