"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { DOC_KINDS, DOC_MAX_BYTES, PRIVATE_DOC_KINDS, type DocKind } from "@/lib/domain/documents";
import { Alert, Field } from "./form";
import { Icon, btn, inputCls } from "./ui";

/** 증빙 서류 올리기: 종류·(어학 성적표면) 어떤 성적인지·기관 공유 여부를 고르고 파일 하나를 올린다 */
export function DocumentUpload({ dict, scores }: { dict: Dictionary; scores: { id: string; label: string }[] }) {
  const router = useRouter();
  const t = dict.docs;
  const [kind, setKind] = useState<DocKind>("LANG_CERT");
  const [scoreId, setScoreId] = useState(scores[0]?.id ?? "");
  const [share, setShare] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function upload(file: File) {
    setError(null);
    setDone(false);
    if (file.size > DOC_MAX_BYTES) return setError(t.errors.tooLarge);
    setBusy(true);
    try {
      const headers: Record<string, string> = { "x-kind": kind, "x-name": encodeURIComponent(file.name), "x-share": share ? "1" : "0", "content-type": "application/octet-stream" };
      if (kind === "LANG_CERT" && scoreId) headers["x-score-id"] = scoreId;
      const res = await fetch("/api/documents", { method: "POST", headers, body: file });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? "invalid");
      }
      setDone(true);
      router.refresh();
    } catch (e) {
      const key = e instanceof Error ? e.message : "invalid";
      setError(t.errors[key as keyof typeof t.errors] ?? t.errors.invalid);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t.kind}>
          <select
            value={kind}
            onChange={(e) => {
              const k = e.target.value as DocKind;
              setKind(k);
              setShare(!PRIVATE_DOC_KINDS.includes(k));
            }}
            className={inputCls}
          >
            {DOC_KINDS.map((k) => (
              <option key={k} value={k}>
                {t.kinds[k]}
              </option>
            ))}
          </select>
        </Field>
        {kind === "LANG_CERT" && (
          <Field label={t.forScore} hint={scores.length === 0 ? t.addScoreFirst : undefined}>
            <select value={scoreId} onChange={(e) => setScoreId(e.target.value)} className={inputCls}>
              <option value="">—</option>
              {scores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} className="mt-0.5 size-4 accent-brand-600" />
        <span>{PRIVATE_DOC_KINDS.includes(kind) ? t.sharePrivate : t.share}</span>
      </label>
      <label className={`${btn.base} ${btn.secondary} ${btn.md} cursor-pointer ${busy ? "pointer-events-none opacity-60" : ""}`}>
        <Icon name="send" className="size-4" />
        {busy ? t.uploading : t.upload}
        <input
          type="file"
          accept="application/pdf,image/png,image/jpeg"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void upload(f);
          }}
        />
      </label>
      <p className="text-xs text-slate-500">{t.formats}</p>
      {done && <Alert tone="success">{t.uploaded}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
