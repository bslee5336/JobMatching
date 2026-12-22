"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { DOC_MAX_BYTES } from "@/lib/domain/documents";
import { Alert } from "./form";
import { btn } from "./ui";

export function AttachButton({ kind, id, dict }: { kind: string; id: string; dict: Dictionary }) {
  const router = useRouter();
  const t = dict.attach;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send(file: File) {
    setError(null);
    if (file.size > DOC_MAX_BYTES) return setError(t.errors.tooLarge);
    setBusy(true);
    try {
      const res = await fetch(`/api/messages/attachments?${new URLSearchParams({ kind, id })}`, { method: "POST", headers: { "x-name": encodeURIComponent(file.name), "content-type": "application/octet-stream" }, body: file });
      if (res.ok) router.refresh();
      else setError(t.errors[(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "failed") as keyof typeof t.errors] ?? t.errors.failed);
    } catch {
      setError(t.errors.failed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      <label className={`${btn.base} ${btn.secondary} ${btn.md} cursor-pointer focus-within:ring-4 focus-within:ring-brand-100 ${busy ? "pointer-events-none opacity-60" : ""}`}>
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="m20 11-8.5 8.5a5 5 0 0 1-7-7L13 4a3.3 3.3 0 0 1 4.7 4.7L9.3 17a1.7 1.7 0 0 1-2.4-2.4L14 7.5" />
        </svg>
        {busy ? dict.docs.uploading : t.button}
        <input
          type="file"
          accept="application/pdf,image/png,image/jpeg"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void send(f);
          }}
        />
      </label>
      <p className="text-xs text-slate-500">{t.hint}</p>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
