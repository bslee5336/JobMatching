import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { canViewVideo, videoResponse } from "@/lib/video";

// 영상 자기소개 보기: 본인·운영자·공유 동의한 지원 기관·위임받은 송출기관만
export async function GET(req: Request, ctx: RouteContext<"/api/video/[candidateId]">) {
  const { candidateId } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 404 });
  const c = await db.candidateProfile.findUnique({ where: { id: candidateId }, select: { id: true, userId: true, videoFile: true, videoMime: true } });
  // 권한이 없으면 영상이 있는지도 알리지 않는다
  if (!c?.videoFile || !c.videoMime || !(await canViewVideo(user, c))) return new Response(null, { status: 404 });
  return videoResponse(c.videoFile, c.videoMime, req.headers.get("range"));
}
