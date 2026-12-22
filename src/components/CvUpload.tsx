"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { applyExtraction, refreshMyMatches } from "@/app/actions/matching";
import type { FillField } from "@/lib/domain/cv";
import type { Extraction } from "@/lib/matching/extract";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { valueLabel } from "./ExtractPanel";
import { Alert } from "./form";
import { Pill } from "./Pill";
import { Card, Icon, btn } from "./ui";

type Result = { source: "AI" | "RULES"; filled: FillField[]; conflicts: FillField[]; extractionId: string; extraction: Extraction };
const MAX = 8 * 1024 * 1024;

/** 이력서 하나로 프로필을 채우고 바로 추천까지 받는다 */
export function CvUpload({ lang, dict, current, aiOn }: { lang: string; dict: Dictionary; current: { title: string; date: string } | null; aiOn: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const t = dict.cv;
  const [step, setStep] = useState<"idle" | "read" | "match" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [ai, setAi] = useState(false);
  const busy = step === "read" || step === "match";
  const onMatches = pathname.endsWith("/matches");

  async function upload(file: File) {
    setError(null);
    setResult(null);
    if (file.size > MAX) return setError(t.errors.tooLarge);
    setStep("read");
    try {
      const res = await fetch("/api/cv", { method: "POST", headers: { "x-name": encodeURIComponent(file.name), "content-type": "application/octet-stream" }, body: file });
      const json = await res.json().catch(() => ({ error: "format" }));
      if (!res.ok) throw new Error(json.error);
      setResult(json as Result);
      setStep("match");
      const m = await refreshMyMatches();
      setAi(m?.source === "AI");
      setStep("done");
      router.refresh();
    } catch (e) {
      setStep("idle");
      setError(t.errors[(e instanceof Error ? e.message : "") as keyof typeof t.errors] ?? t.errors.failed);
    }
  }

  return (
    <Card className="border-brand-100 bg-gradient-to-br from-brand-50/70 to-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start gap-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-600 text-white">
          <Icon name="clipboard" className="size-5" />
        </span>
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="font-semibold">{t.title}</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">{t.body}</p>
          <p className="mt-2 text-xs text-slate-500">
            {aiOn ? t.privacyAi : t.privacyRules} {t.formats}
          </p>
          {current && <p className="mt-2 text-xs text-slate-600">{fill(t.current, current)}</p>}
        </div>
        <label className={`${btn.base} ${btn.primary} ${btn.md} cursor-pointer focus-within:ring-4 focus-within:ring-brand-200 ${busy ? "pointer-events-none opacity-60" : ""}`}>
          {current ? t.replace : t.upload}
          <input
            type="file"
            accept=".pdf,.docx,.jpg,.jpeg,.png,image/jpeg,image/png,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void upload(f);
            }}
          />
        </label>
      </div>

      <div aria-live="polite" className="mt-3 space-y-3 empty:hidden">
        {busy && (
          <p className="flex items-center gap-2 text-sm font-medium text-brand-800">
            <Icon name="refresh" className="size-4 animate-spin" />
            {step === "read" ? t.reading : t.matching}
          </p>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        {result && step === "done" && (
          <>
            <Alert tone="success">{ai ? t.doneAi : t.doneRules}</Alert>
            {result.filled.length > 0 && (
              <div className="space-y-1.5 text-sm">
                <p className="font-medium text-slate-700">{t.filled}</p>
                <div className="flex flex-wrap gap-1.5">
                  {result.filled.map((f) => (
                    <Pill key={f} tone="emerald">
                      {dict.ai.fields[f]}
                      {valueLabel(result.extraction, f, dict) ? `: ${valueLabel(result.extraction, f, dict)}` : ""}
                    </Pill>
                  ))}
                </div>
              </div>
            )}
            {result.filled.length === 0 && result.conflicts.length === 0 && <p className="text-sm text-slate-600">{t.nothing}</p>}
            {result.conflicts.length > 0 && (
              <form
                action={async (fd) => {
                  await applyExtraction(fd);
                  setResult({ ...result, conflicts: [] });
                }}
                className="space-y-2 rounded-xl border bg-white p-4 text-sm"
              >
                <input type="hidden" name="extractionId" value={result.extractionId} />
                <p className="font-medium text-slate-800">{t.conflicts}</p>
                {result.conflicts.map((f) => (
                  <label key={f} className="flex items-start gap-2.5">
                    <input type="checkbox" name="field" value={f} className="mt-0.5 size-4 accent-brand-600" />
                    <span>
                      {dict.ai.fields[f]}: {valueLabel(result.extraction, f, dict)}
                    </span>
                  </label>
                ))}
                <button className={`${btn.base} ${btn.secondary} h-9 px-3 text-xs`}>{t.applyConflicts}</button>
              </form>
            )}
            <div className="flex flex-wrap gap-4 text-sm font-semibold text-brand-700">
              {!onMatches && (
                <Link href={`/${lang}/matches`} className="hover:underline">
                  {t.seeMatches} →
                </Link>
              )}
              {onMatches && (
                <Link href={`/${lang}/profile`} className="hover:underline">
                  {t.editProfile} →
                </Link>
              )}
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
