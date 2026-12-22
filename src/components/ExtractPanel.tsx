"use client";

import { useActionState } from "react";
import { applyExtraction, extractFromSummary } from "@/app/actions/matching";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Extraction } from "@/lib/matching/extract";
import { Alert, textareaCls } from "./form";
import { Pill } from "./Pill";
import { Card, Icon, btn } from "./ui";

type FieldKey = keyof Dictionary["ai"]["fields"];
const FIELDS: FieldKey[] = ["jobCategories", "skills", "experienceMonths", "highestEdu", "goals", "studyLevels", "majors"];

export function valueLabel(e: Extraction, f: FieldKey, dict: Dictionary): string | null {
  const en = dict.enums;
  const join = (xs: string[], table?: Record<string, string>) => (xs.length ? xs.map((x) => table?.[x] ?? x).join(", ") : null);
  switch (f) {
    case "jobCategories":
      return join(e.jobCategories, en.jobCategory);
    case "skills":
      return join(e.skills);
    case "experienceMonths":
      return e.experienceMonths != null ? String(e.experienceMonths) : null;
    case "highestEdu":
      return e.highestEdu ? en.edu[e.highestEdu] : null;
    case "goals":
      return join(e.goals, en.goal);
    case "studyLevels":
      return join(e.studyLevels, en.studyLevel);
    case "majors":
      return join(e.majors);
  }
}

export function ExtractPanel({ summary, dict }: { summary: string; dict: Dictionary }) {
  const [state, action, pending] = useActionState(extractFromSummary, undefined);
  const t = dict.ai;
  const e = state?.extraction;

  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-600">
          <Icon name="sparkles" className="size-4" />
        </span>
        <div>
          <h2 className="font-semibold">{t.extractTitle}</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">{t.extractBody}</p>
        </div>
      </div>

      {!e && (
        <form action={action} className="mt-4 space-y-3">
          <textarea name="text" defaultValue={summary} maxLength={4000} className={`${textareaCls} min-h-24`} />
          {state?.error && <Alert tone="error">{t.errors[state.error as keyof typeof t.errors] ?? t.errors.aiError}</Alert>}
          <button disabled={pending} className={`${btn.base} ${btn.secondary} ${btn.md}`}>
            <Icon name="sparkles" className="size-4 text-violet-600" />
            {pending ? t.extracting : t.extractRun}
          </button>
        </form>
      )}

      {e && state?.extractionId && (
        <form action={applyExtraction} className="mt-4 space-y-3">
          <input type="hidden" name="extractionId" value={state.extractionId} />
          <Pill tone="violet">{t.badge}</Pill>
          <ul className="divide-y rounded-xl border">
            {FIELDS.map((f) => {
              const v = valueLabel(e, f, dict);
              const ev = e.evidence.find((x) => x.field === f);
              return (
                <li key={f} className="flex items-start gap-3 px-4 py-3 text-sm">
                  <input type="checkbox" name="field" value={f} defaultChecked={!!v} disabled={!v} className="mt-1 size-4 accent-brand-600" aria-label={t.fields[f]} />
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800">{t.fields[f]}</p>
                    <p className="text-slate-600">{v ?? t.none}</p>
                    {v && ev && (
                      <p className="mt-0.5 text-xs text-slate-400">
                        {t.evidence}: “{ev.quote}”
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <button className={`${btn.base} ${btn.primary} ${btn.md}`}>{t.extractApply}</button>
        </form>
      )}
    </Card>
  );
}
