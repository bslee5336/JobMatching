import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Locale } from "@/lib/i18n/config";
import { availableCaptions, type CaptionLang, type Segment } from "@/lib/domain/transcript";

type Transcript = { status: string; videoFile: string; lang: string | null; segments: unknown; translations: unknown; summary: unknown } | null | undefined;

const LANG_LABEL: Record<CaptionLang, string> = { ko: "한국어", vi: "Tiếng Việt", en: "English" };

/** 영상 자기소개 + 자동 자막(로컬 Whisper) + AI 요약. 자막·요약은 영상이 바뀌면 다시 만든다 */
export function VideoPlayer({
  candidateId,
  videoFile,
  transcript,
  lang,
  dict,
  version,
  preload = "none",
}: {
  candidateId: string;
  videoFile: string;
  transcript: Transcript;
  lang: Locale;
  dict: Dictionary;
  version?: number;
  preload?: "none" | "metadata";
}) {
  const t = transcript && transcript.videoFile === videoFile ? transcript : null;
  const segments = (t?.segments as Segment[] | undefined) ?? [];
  const caps = t?.status === "DONE" ? availableCaptions(t.lang, (t.translations ?? {}) as Partial<Record<CaptionLang, string[]>>, segments.length) : [];
  const summary = (t?.summary ?? {}) as Partial<Record<CaptionLang, string>>;
  const def = caps.includes(lang) ? lang : caps[0];
  const q = version ? `?v=${version}` : "";
  return (
    <div className="space-y-2">
      <video controls preload={preload} src={`/api/video/${candidateId}${q}`} className="aspect-video w-full rounded-lg bg-slate-900">
        {caps.map((l) => (
          <track key={l} kind="subtitles" srcLang={l} label={LANG_LABEL[l]} src={`/api/video/${candidateId}/captions?lang=${l}${version ? `&v=${version}` : ""}`} default={l === def} />
        ))}
      </video>
      {t && (t.status === "PENDING" || t.status === "RUNNING") && <p className="text-xs text-slate-500">{dict.video.captionsPending}</p>}
      {summary[lang] && (
        <div className="rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
          <p className="mb-1 font-semibold text-slate-500">{dict.video.aiSummary}</p>
          <p>{summary[lang]}</p>
        </div>
      )}
    </div>
  );
}
