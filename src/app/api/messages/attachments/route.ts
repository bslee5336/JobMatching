import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { DOC_MAX_BYTES, safeTitle, sniffDocument } from "@/lib/domain/documents";
import { writeDocumentFile } from "@/lib/documents";
import { isThreadKind, loadThread, threadWhere } from "@/lib/messages";
import { notify, orgMemberIds } from "@/lib/notify";
import { allow } from "@/lib/ratelimit";

// 메시지에 파일 붙이기 (스레드 참여자, 열린 스레드). 본문: 파일 바이트(최대 8MB). 파일 하나가 메시지 하나가 된다
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host || !URL.canParse(origin) || new URL(origin).host !== host) return Response.json({ error: "forbidden" }, { status: 403 });
  const user = await getCurrentUser();
  const q = new URL(req.url).searchParams;
  const kind = q.get("kind") ?? "";
  const id = q.get("id") ?? "";
  const t = user && isThreadKind(kind) ? await loadThread(kind, id, user) : null;
  if (!user || !t || !isThreadKind(kind)) return Response.json({ error: "forbidden" }, { status: 403 });
  if (!t.open) return Response.json({ error: "closed" }, { status: 409 });
  if (!(await allow(`attach:${user.id}`, 30, 3600))) return Response.json({ error: "rate" }, { status: 429 });
  if (Number(req.headers.get("content-length") ?? "0") > DOC_MAX_BYTES) return Response.json({ error: "tooLarge" }, { status: 413 });
  const body = Buffer.from(await req.arrayBuffer());
  if (body.length > DOC_MAX_BYTES) return Response.json({ error: "tooLarge" }, { status: 413 });
  const fmt = sniffDocument(body.subarray(0, 16));
  if (!fmt) return Response.json({ error: "format" }, { status: 415 });
  let title = "file";
  try {
    title = safeTitle(decodeURIComponent(req.headers.get("x-name") ?? ""));
  } catch {
    /* 잘못 인코딩된 이름은 기본값 */
  }
  const file = await writeDocumentFile(user.id, fmt, body);
  await db.message.create({ data: { ...threadWhere(kind, id), senderId: user.id, body: "", attachment: { create: { file, title, mime: fmt.mime, size: body.length } } } });
  const to = t.side === "CANDIDATE" ? await orgMemberIds(t.org.id) : [t.candidateUserId];
  await notify(to.filter((u) => u !== user.id), "MESSAGE_NEW", { title: t.title }, `/messages/${kind}/${id}`);
  return Response.json({ ok: true });
}
