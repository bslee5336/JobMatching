"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { Alert } from "./form";
import { Icon, btn } from "./ui";

const CHUNK = 4 * 1024 * 1024;
const MAX_BYTES = 60 * 1024 * 1024;
const MAX_SECONDS = 150;

/** 영상 길이를 브라우저에서 확인 (서버는 형식·크기만 확인) */
function durationOf(file: File) {
  return new Promise<number>((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      URL.revokeObjectURL(v.src);
      resolve(v.duration);
    };
    v.onerror = () => resolve(NaN);
    v.src = URL.createObjectURL(file);
  });
}

/** CA-06 영상 자기소개 업로드: 4MB 조각으로 순서대로 올린다 */
export function VideoUpload({ dict, hasVideo }: { dict: Dictionary; hasVideo: boolean }) {
  const router = useRouter();
  const t = dict.video;
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setError(null);
    if (file.size > MAX_BYTES) return setError(t.errors.tooLarge);
    const secs = await durationOf(file);
    if (Number.isFinite(secs) && secs > MAX_SECONDS) return setError(t.errors.tooLong);
    const uploadId = crypto.randomUUID().replace(/-/g, "");
    setProgress(0);
    try {
      for (let offset = 0; offset < file.size; offset += CHUNK) {
        const res = await fetch("/api/video", {
          method: "POST",
          headers: { "x-upload-id": uploadId, "x-offset": String(offset), "x-total": String(file.size), "content-type": "application/octet-stream" },
          body: file.slice(offset, offset + CHUNK),
        });
        if (!res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(j.error ?? "invalid");
        }
        setProgress(Math.min(100, Math.round(((offset + CHUNK) / file.size) * 100)));
      }
      setProgress(null);
      router.refresh();
    } catch (e) {
      setProgress(null);
      const key = e instanceof Error ? e.message : "invalid";
      setError(t.errors[key as keyof typeof t.errors] ?? t.errors.invalid);
    }
  }

  return (
    <div className="space-y-2">
      <label className={`${btn.base} ${btn.secondary} ${btn.md} cursor-pointer ${progress !== null ? "pointer-events-none opacity-60" : ""}`}>
        <Icon name="send" className="size-4" />
        {hasVideo ? t.replace : t.upload}
        <input
          type="file"
          accept="video/mp4,video/webm,video/quicktime"
          className="sr-only"
          disabled={progress !== null}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void upload(f);
          }}
        />
      </label>
      {progress !== null && (
        <div className="space-y-1">
          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${Math.max(progress, 3)}%` }} />
          </div>
          <p className="text-xs text-slate-500">{fill(t.uploading, { pct: progress })}</p>
        </div>
      )}
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
