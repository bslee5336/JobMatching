import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { DOC_KINDS, DOC_MAX_BYTES, DOC_MAX_COUNT, PRIVATE_DOC_KINDS, safeTitle, sniffDocument, type DocKind } from "@/lib/domain/documents";
import { isOneOf } from "@/lib/domain/catalog";
import { writeDocumentFile } from "@/lib/documents";
import { allow } from "@/lib/ratelimit";

// 증빙 서류 올리기 (후보자 본인). 본문: 파일 바이트(최대 8MB). 헤더: x-kind, x-name(URI 인코딩), x-share(1|0), x-score-id
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) return Response.json({ error: "forbidden" }, { status: 403 });
  const user = await getCurrentUser();
  if (!user || user.role !== "CANDIDATE") return Response.json({ error: "forbidden" }, { status: 403 });
  const profile = await db.candidateProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
  if (!profile) return Response.json({ error: "forbidden" }, { status: 403 });
  if (!(await allow(`doc:${user.id}`, 30, 3600))) return Response.json({ error: "rate" }, { status: 429 });

  const kind = req.headers.get("x-kind") ?? "";
  if (!isOneOf(DOC_KINDS, kind)) return Response.json({ error: "invalid" }, { status: 400 });
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > DOC_MAX_BYTES) return Response.json({ error: "tooLarge" }, { status: 413 });
  const body = Buffer.from(await req.arrayBuffer());
  if (body.length === 0) return Response.json({ error: "invalid" }, { status: 400 });
  if (body.length > DOC_MAX_BYTES) return Response.json({ error: "tooLarge" }, { status: 413 });
  const fmt = sniffDocument(body.subarray(0, 16));
  if (!fmt) return Response.json({ error: "format" }, { status: 415 });

  if ((await db.candidateDocument.count({ where: { candidateId: profile.id } })) >= DOC_MAX_COUNT) return Response.json({ error: "count" }, { status: 400 });
  let languageScoreId: string | null = null;
  const scoreId = req.headers.get("x-score-id");
  if (kind === "LANG_CERT" && scoreId) {
    const s = await db.languageScore.findFirst({ where: { id: scoreId, candidateId: profile.id }, select: { id: true } });
    if (!s) return Response.json({ error: "invalid" }, { status: 400 });
    languageScoreId = s.id;
  }
  let title = "document";
  try {
    title = safeTitle(decodeURIComponent(req.headers.get("x-name") ?? ""));
  } catch {
    /* 잘못 인코딩된 이름은 기본값 */
  }
  const share = req.headers.get("x-share");
  const shareWithOrgs = share === null ? !PRIVATE_DOC_KINDS.includes(kind as DocKind) : share === "1";

  const file = await writeDocumentFile(profile.id, fmt, body);
  const doc = await db.candidateDocument.create({
    data: { candidateId: profile.id, kind, title, file, mime: fmt.mime, size: body.length, shareWithOrgs, languageScoreId },
    select: { id: true },
  });
  return Response.json({ id: doc.id });
}
