import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { canViewVideo } from "@/lib/video";
import { CAPTION_LANGS, availableCaptions, toWebVtt, type CaptionLang, type Segment } from "@/lib/domain/transcript";

// 영상 자기소개 자막 (WebVTT). 영상과 같은 권한. ?lang=ko|vi|en
export async function GET(req: Request, ctx: RouteContext<"/api/video/[candidateId]/captions">) {
  const { candidateId } = await ctx.params;
  const lang = new URL(req.url).searchParams.get("lang") as CaptionLang;
  if (!(CAPTION_LANGS as readonly string[]).includes(lang)) return new Response(null, { status: 404 });
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 404 });
  const c = await db.candidateProfile.findUnique({ where: { id: candidateId }, select: { id: true, userId: true, videoFile: true, transcript: true } });
  const t = c?.transcript;
  if (!c?.videoFile || !t || t.status !== "DONE" || t.videoFile !== c.videoFile || !(await canViewVideo(user, c))) return new Response(null, { status: 404 });
  const segments = t.segments as Segment[];
  const translations = t.translations as Partial<Record<CaptionLang, string[]>>;
  if (!availableCaptions(t.lang, translations, segments.length).includes(lang)) return new Response(null, { status: 404 });
  const texts = lang === t.lang ? undefined : translations[lang];
  return new Response(toWebVtt(segments, texts), {
    headers: { "Content-Type": "text/vtt; charset=utf-8", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
