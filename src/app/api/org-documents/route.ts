import { db } from "@/lib/db";
import { currentOrgMember, orgRole } from "@/lib/auth/org";
import { adminIds } from "@/lib/billing";
import { DOC_MAX_BYTES, safeTitle, sniffDocument } from "@/lib/domain/documents";
import { ORG_DOC_KINDS, ORG_DOC_MAX_COUNT } from "@/lib/domain/orgDocs";
import { isOneOf } from "@/lib/domain/catalog";
import { writeDocumentFile } from "@/lib/documents";
import { notify } from "@/lib/notify";
import { allow } from "@/lib/ratelimit";

// 기관 인증 서류 올리기 (기관 대표). 본문: 파일 바이트(최대 8MB). 헤더: x-kind, x-name(URI 인코딩)
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host || !URL.canParse(origin) || new URL(origin).host !== host) return Response.json({ error: "forbidden" }, { status: 403 });
  const me = await currentOrgMember();
  if (!me || (await orgRole(me.user.id, me.org.id)) !== "OWNER" || me.org.verifyStatus === "SUSPENDED") return Response.json({ error: "forbidden" }, { status: 403 });
  if (!(await allow(`orgdoc:${me.org.id}`, 30, 3600))) return Response.json({ error: "rate" }, { status: 429 });

  const kind = req.headers.get("x-kind") ?? "";
  if (!isOneOf(ORG_DOC_KINDS, kind)) return Response.json({ error: "invalid" }, { status: 400 });
  if (Number(req.headers.get("content-length") ?? "0") > DOC_MAX_BYTES) return Response.json({ error: "tooLarge" }, { status: 413 });
  const body = Buffer.from(await req.arrayBuffer());
  if (body.length === 0) return Response.json({ error: "invalid" }, { status: 400 });
  if (body.length > DOC_MAX_BYTES) return Response.json({ error: "tooLarge" }, { status: 413 });
  const fmt = sniffDocument(body.subarray(0, 16));
  if (!fmt) return Response.json({ error: "format" }, { status: 415 });
  if ((await db.orgDocument.count({ where: { orgId: me.org.id } })) >= ORG_DOC_MAX_COUNT) return Response.json({ error: "count" }, { status: 400 });

  let title = "document";
  try {
    title = safeTitle(decodeURIComponent(req.headers.get("x-name") ?? ""));
  } catch {
    /* 잘못 인코딩된 이름은 기본값 */
  }
  const file = await writeDocumentFile(me.org.id, fmt, body);
  const doc = await db.orgDocument.create({
    data: { orgId: me.org.id, kind, title, file, mime: fmt.mime, size: body.length, uploadedById: me.user.id },
    select: { id: true },
  });
  // 여러 장을 이어서 올려도 운영자 알림은 기관마다 한 시간에 한 번
  if (await allow(`orgdoc-notify:${me.org.id}`, 1, 3600)) {
    await notify(await adminIds(), "ORG_DOC_NEW", { title: me.org.nameKo }, `/admin/orgs?status=${me.org.verifyStatus === "VERIFIED" ? "DOCS" : me.org.verifyStatus}`);
  }
  return Response.json({ id: doc.id });
}
