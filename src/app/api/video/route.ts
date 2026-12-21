import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { appendChunk, VIDEO_CHUNK_BYTES } from "@/lib/video";

// 영상 자기소개 업로드 (조각 단위). 헤더: x-upload-id, x-offset, x-total. 본문: 조각 바이트.
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) return Response.json({ error: "forbidden" }, { status: 403 });
  const user = await getCurrentUser();
  if (!user || user.role !== "CANDIDATE") return Response.json({ error: "forbidden" }, { status: 403 });
  const profile = await db.candidateProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
  if (!profile) return Response.json({ error: "forbidden" }, { status: 403 });

  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > VIDEO_CHUNK_BYTES) return Response.json({ error: "invalid" }, { status: 413 });
  const body = Buffer.from(await req.arrayBuffer());
  const r = await appendChunk(profile.id, req.headers.get("x-upload-id") ?? "", Number(req.headers.get("x-offset")), Number(req.headers.get("x-total")), body);
  if (!r.ok) return Response.json({ error: r.error }, { status: r.status });
  return Response.json({ done: r.done, size: r.size });
}
