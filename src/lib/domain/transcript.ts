// 영상 자기소개 자막 (Phase 5) — 순수 함수: Whisper 출력 해석, WebVTT 만들기

export type Segment = { s: number; e: number; t: string };
export const CAPTION_LANGS = ["ko", "vi", "en"] as const;
export type CaptionLang = (typeof CAPTION_LANGS)[number];

/**
 * whisper.cpp `-oj` 출력 → 문장 목록.
 * { result: { language }, transcription: [{ offsets: { from, to } (ms), text }] }
 * 빈 문장, Whisper가 무음에 붙이는 표시([음악], (박수) 등)는 뺀다.
 */
export function parseWhisperJson(raw: unknown): { lang: string | null; segments: Segment[] } {
  const j = raw as { result?: { language?: unknown }; transcription?: { offsets?: { from?: unknown; to?: unknown }; text?: unknown }[] };
  const lang = typeof j?.result?.language === "string" ? j.result.language : null;
  const segments: Segment[] = [];
  for (const x of Array.isArray(j?.transcription) ? j.transcription : []) {
    const t = typeof x?.text === "string" ? x.text.replace(/\s+/g, " ").trim() : "";
    const s = Number(x?.offsets?.from) / 1000;
    const e = Number(x?.offsets?.to) / 1000;
    if (!t || !Number.isFinite(s) || !Number.isFinite(e) || e < s) continue;
    if (/^[[(（].*[\])）]$/.test(t)) continue;
    segments.push({ s: Math.round(s * 100) / 100, e: Math.round(e * 100) / 100, t: t.slice(0, 500) });
  }
  return { lang, segments: segments.slice(0, 400) };
}

const ts = (sec: number) => {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(r).padStart(3, "0")}`;
};

/** WebVTT. texts를 주면(번역) 같은 시간에 그 문장을 쓴다. 자막 문법을 깨는 "-->"와 빈 줄은 없앤다 */
export function toWebVtt(segments: Segment[], texts?: string[]) {
  const lines = ["WEBVTT", ""];
  segments.forEach((seg, i) => {
    const text = (texts?.[i] ?? seg.t).replace(/-->/g, "→").replace(/\r?\n\s*\r?\n/g, "\n").replace(/[<&]/g, (c) => (c === "<" ? "&lt;" : "&amp;")).trim();
    if (!text) return;
    lines.push(String(i + 1), `${ts(seg.s)} --> ${ts(Math.max(seg.e, seg.s + 0.5))}`, text, "");
  });
  return lines.join("\n");
}

/** 자막을 줄 수 있는 언어: 원문(감지 언어) + 번역된 언어 */
export function availableCaptions(lang: string | null, translations: Partial<Record<CaptionLang, string[]>>, segmentCount: number): CaptionLang[] {
  const out = new Set<CaptionLang>();
  if (lang && (CAPTION_LANGS as readonly string[]).includes(lang)) out.add(lang as CaptionLang);
  for (const l of CAPTION_LANGS) if (translations[l]?.length === segmentCount && segmentCount > 0) out.add(l);
  return [...out];
}
