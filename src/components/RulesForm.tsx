"use client";

import { useActionState } from "react";
import { previewRules, saveRules, type RulesState } from "@/app/actions/rules";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { EDU_LEVELS, KR_VISA_TYPES, STUDY_LEVELS } from "@/lib/domain/catalog";
import { TUNABLE_RULES, statusOnlyText, type RulePolicy } from "@/lib/domain/rulePolicy";
import { Alert, ChipGroup, Field, FormSection, Select, optionsOf, textareaCls } from "./form";
import { btn, inputCls } from "./ui";

const fill = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(p[k] ?? ""));

/** AD-03 규칙 편집: 값 입력 → 영향 미리보기 → 메모와 함께 저장 */
export function RulesForm({ policy, dict }: { policy: RulePolicy; dict: Dictionary }) {
  const t = dict.rulesAdmin;
  const [pre, preview, previewing] = useActionState<RulesState, FormData>(previewRules, undefined);
  const [saved, save, saving] = useActionState<RulesState, FormData>(saveRules, undefined);
  const visaOptions = ["E-9", "E-10", ...KR_VISA_TYPES].map((v) => ({ value: v, label: v }));
  const sevOptions = [
    { value: "HARD", label: t.hard },
    { value: "SOFT", label: t.soft },
  ];
  const err = (s: RulesState) => (s && "error" in s ? s.error : null);
  const errText = (e: string) => (e.startsWith("field:") ? fill(t.errors.field, { field: t.fields[e.slice(6) as keyof typeof t.fields] ?? e.slice(6) }) : (t.errors[e as keyof typeof t.errors] ?? t.errors.invalid));
  const p = pre && "preview" in pre ? pre.preview : null;
  const done = saved && "saved" in saved ? saved.saved : null;

  return (
    <div className="space-y-6">
      <form action={preview} className="space-y-6">
        <FormSection title={t.visaSection}>
          <div className="space-y-5">
            <ChipGroup name="forbiddenVisas" label={t.fields.forbiddenVisas} options={visaOptions} selected={policy.forbiddenVisas} />
            <p className="-mt-3 text-xs text-slate-500">{t.forbiddenHelp}</p>
            <Field label={t.fields.statusOnlyVisas} hint={t.statusOnlyHelp}>
              <textarea name="statusOnlyVisas" defaultValue={statusOnlyText(policy)} rows={7} className={`${textareaCls} font-mono text-xs`} />
            </Field>
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" name="e7MinEduHard" value="1" defaultChecked={policy.e7MinEduHard} className="size-4 accent-brand-600" />
              <span className="font-medium text-slate-700">{t.fields.e7MinEduHard}</span>
            </label>
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" name="krGradExperienceWaiver" value="1" defaultChecked={policy.krGradExperienceWaiver} className="size-4 accent-brand-600" />
              <span className="font-medium text-slate-700">{t.fields.krGradExperienceWaiver}</span>
            </label>
            <Field label={t.fields.krGradWindowMonths} className="max-w-xs">
              <input name="krGradWindowMonths" type="number" min={0} max={24} defaultValue={policy.krGradWindowMonths} className={inputCls} />
            </Field>
          </div>
        </FormSection>

        <FormSection title={t.severitySection}>
          <p className="mb-4 text-sm text-slate-600">{t.severityHelp}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {TUNABLE_RULES.map((r) => (
              <Field key={r} label={t.rules[r]}>
                <Select name={`sev_${r}`} options={sevOptions} defaultValue={policy.severity[r]} />
              </Field>
            ))}
          </div>
        </FormSection>

        <FormSection title={t.studySection}>
          <div className="grid gap-3 sm:grid-cols-4">
            {STUDY_LEVELS.map((l) => (
              <Field key={l} label={fill(t.minEduFor, { level: dict.enums.studyLevel[l] })}>
                <Select name={`minEdu_${l}`} options={optionsOf(EDU_LEVELS, dict.enums.edu)} defaultValue={policy.defaultMinEdu[l]} />
              </Field>
            ))}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label={t.fields.termsPerTopikLevel} hint={t.estimateHelp}>
              <input name="termsPerTopikLevel" type="number" step="0.5" min={0.5} max={6} defaultValue={policy.termsPerTopikLevel} className={inputCls} />
            </Field>
            <Field label={t.fields.monthsPerTerm}>
              <input name="monthsPerTerm" type="number" min={1} max={6} defaultValue={policy.monthsPerTerm} className={inputCls} />
            </Field>
          </div>
        </FormSection>

        {err(pre) && <Alert tone={err(pre) === "noChange" ? "info" : "error"}>{errText(err(pre)!)}</Alert>}
        <button disabled={previewing} className={`${btn.base} ${btn.secondary} ${btn.md}`}>
          {previewing ? t.previewing : t.preview}
        </button>
      </form>

      {p && !done && (
        <FormSection title={t.impactTitle}>
          <div className="space-y-4 text-sm">
            <p>
              <span className="font-medium">{t.changed}:</span> {p.changed.map((c) => t.fields[c.split(".")[0] as keyof typeof t.fields] + (c.includes(".") ? ` (${c.split(".")[1]})` : "")).join(" · ")}
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label={t.blocked} value={p.impact.blocked} tone="red" />
              <Stat label={t.unblocked} value={p.impact.unblocked} tone="emerald" />
              <Stat label={t.softened} value={p.impact.softened} tone="slate" />
            </div>
            <p className="text-xs text-slate-500">{fill(t.pairs, { n: p.impact.pairs })}</p>
            {p.impact.top.length > 0 && (
              <ul className="divide-y rounded-xl border text-sm">
                {p.impact.top.map((o) => (
                  <li key={o.id} className="flex justify-between gap-3 px-3 py-2">
                    <span className="truncate">{o.title}</span>
                    <span className="shrink-0 text-xs text-slate-500">
                      −{o.blocked} / +{o.unblocked}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <form action={save} className="space-y-3">
              <input type="hidden" name="json" value={p.json} />
              <Field label={t.note} hint={t.noteHelp}>
                <input name="note" required minLength={3} maxLength={300} className={inputCls} />
              </Field>
              {err(saved) && <Alert tone="error">{errText(err(saved)!)}</Alert>}
              <button disabled={saving} className={`${btn.base} ${btn.primary} ${btn.md}`}>
                {saving ? t.saving : t.save}
              </button>
            </form>
          </div>
        </FormSection>
      )}
      {done && <Alert tone="success">{fill(t.saved, { v: done })}</Alert>}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: "red" | "emerald" | "slate" }) {
  const c = { red: "text-red-700 bg-red-50", emerald: "text-emerald-700 bg-emerald-50", slate: "text-slate-700 bg-slate-50" }[tone];
  return (
    <div className={`rounded-xl p-3 ${c}`}>
      <p className="text-xs">{label}</p>
      <p className="text-2xl font-extrabold">{value}</p>
    </div>
  );
}
