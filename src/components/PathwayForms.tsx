"use client";

import { useActionState } from "react";
import { applyPathwayDegree, createPathway } from "@/app/actions/pathways";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Alert, Field, textareaCls } from "./form";
import { btn, inputCls } from "./ui";

type Opt = { id: string; label: string };

/** 대학: 패키지 만들기 */
export function PathwayCreateForm({ langPrograms, degreePrograms, dict }: { langPrograms: Opt[]; degreePrograms: Opt[]; dict: Dictionary }) {
  const [state, action, pending] = useActionState(createPathway, undefined);
  const t = dict.pathway;
  if (langPrograms.length === 0 || degreePrograms.length === 0) return <p className="text-sm text-slate-500">{t.needPrograms}</p>;
  return (
    <form key={state?.v ?? 0} action={action} className="space-y-4">
      {state?.error && <Alert tone="error">{t.errors[state.error as keyof typeof t.errors] ?? t.errors.invalid}</Alert>}
      {state?.done && <Alert tone="success">{t.created}</Alert>}
      <Field label={t.name}>
        <input name="title" required minLength={2} maxLength={200} placeholder={t.namePh} className={inputCls} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.step1}>
          <select name="langProgramId" required className={inputCls}>
            {langPrograms.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t.step2}>
          <select name="degreeProgramId" required className={inputCls}>
            {degreePrograms.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label={t.minTopik} hint={t.minTopikHint}>
        <select name="minTopik" defaultValue="3" className={inputCls}>
          {[0, 1, 2, 3, 4, 5, 6].map((n) => (
            <option key={n} value={n}>
              {n === 0 ? t.useDegreeReq : `TOPIK ${n}`}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t.description}>
        <textarea name="description" maxLength={3000} rows={3} className={`${textareaCls} min-h-20`} />
      </Field>
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md}`}>
        {t.create}
      </button>
    </form>
  );
}

/** 후보자: 학위 단계로 이어서 지원 */
export function PathwayProgressForm({ applicationId, orgName, dict }: { applicationId: string; orgName: string; dict: Dictionary }) {
  const [state, action, pending] = useActionState(applyPathwayDegree, undefined);
  const t = dict.pathway;
  if (state?.done) return <Alert tone="success">{t.progressed}</Alert>;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="applicationId" value={applicationId} />
      {state?.error && <Alert tone="error">{t.errors[state.error as keyof typeof t.errors] ?? t.errors.invalid}</Alert>}
      <label className="flex items-start gap-2 text-xs text-slate-700">
        <input type="checkbox" name="consentShare" required className="mt-0.5 size-4 accent-brand-600" />
        <span>{dict.apply.consentShare.replace("{org}", orgName)}</span>
      </label>
      <button disabled={pending} className={`${btn.base} ${btn.primary} h-8 px-3 text-xs`}>
        {t.applyDegree}
      </button>
    </form>
  );
}
