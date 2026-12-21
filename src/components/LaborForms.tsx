"use client";

import { useActionState } from "react";
import { claimAccount, grantLaborDelegation, registerWorker } from "@/app/actions/labor";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { EDU_LEVELS, JOB_CATEGORIES } from "@/lib/domain/catalog";
import { Alert, ChipGroup, Field, Select, optionsOf } from "./form";
import { btn, inputCls } from "./ui";

/** 송출기관: 근로자 대리 등록 (LA-02) */
export function RegisterWorkerForm({ dict }: { dict: Dictionary }) {
  const [state, action, pending] = useActionState(registerWorker, undefined);
  const t = dict.labor;
  const f = dict.profile.fields;
  const e = dict.enums;
  return (
    // 등록 후 입력란을 비운다
    <form key={state?.v ?? 0} action={action} className="space-y-4">
      {state?.error && <Alert tone="error">{t.errors[state.error as keyof typeof t.errors] ?? t.errors.invalid}</Alert>}
      {state?.done && <Alert tone="success">{t.registered}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={f.name}>
          <input name="name" required maxLength={100} className={inputCls} />
        </Field>
        <Field label={dict.auth.email} hint={t.emailHint}>
          <input name="email" type="email" required className={inputCls} />
        </Field>
        <Field label={t.workerLang}>
          <Select name="locale" defaultValue="vi" options={["vi", "ko", "en"].map((l) => ({ value: l, label: e.locale[l as keyof typeof e.locale] }))} />
        </Field>
        <Field label={f.phone}>
          <input name="phone" type="tel" maxLength={30} className={inputCls} />
        </Field>
        <Field label={f.birthDate}>
          <input name="birthDate" type="date" className={inputCls} />
        </Field>
        <Field label={f.residence}>
          <input name="residence" maxLength={100} placeholder={f.residencePh} className={inputCls} />
        </Field>
        <Field label={f.highestEdu}>
          <Select name="highestEdu" options={optionsOf(EDU_LEVELS, e.edu)} placeholder="—" />
        </Field>
        <Field label={f.experienceMonths}>
          <input name="experienceMonths" type="number" min={0} max={600} className={inputCls} />
        </Field>
        <Field label={t.topik}>
          <Select name="topik" defaultValue="0" options={[0, 1, 2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: n === 0 ? "—" : `TOPIK ${n}` }))} />
        </Field>
        <Field label={f.skills} hint={dict.form.commaHint}>
          <input name="skills" maxLength={500} placeholder={f.skillsPh} className={inputCls} />
        </Field>
      </div>
      <ChipGroup name="jobCategories" label={f.jobCategories} options={optionsOf(JOB_CATEGORIES, e.jobCategory)} selected={[]} />
      <label className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
        <input type="checkbox" name="confirmConsent" required className="mt-0.5 size-4 accent-brand-600" />
        <span>{t.confirmConsent}</span>
      </label>
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md}`}>
        {pending ? dict.common.loading : t.register}
      </button>
    </form>
  );
}

/** 근로자 본인: 코드로 계정 열기 */
export function ClaimForm({ lang, email, dict }: { lang: Locale; email: string; dict: Dictionary }) {
  const [state, action, pending] = useActionState(claimAccount, undefined);
  const t = dict.labor;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="lang" value={lang} />
      <Field label={dict.auth.email}>
        <input name="email" type="email" required defaultValue={email} autoComplete="email" className={inputCls} />
      </Field>
      <Field label={t.code}>
        <input name="code" required inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" className={`${inputCls} tracking-[0.4em]`} />
      </Field>
      <Field label={dict.auth.password}>
        <input name="password" type="password" required minLength={8} autoComplete="new-password" className={inputCls} />
      </Field>
      <div className="space-y-2.5 rounded-xl border p-4 text-sm text-slate-700">
        <label className="flex items-start gap-2.5">
          <input type="checkbox" name="consentPrivacy" required className="mt-0.5 size-4 accent-brand-600" />
          <span>{dict.auth.consentPrivacy}</span>
        </label>
        <label className="flex items-start gap-2.5">
          <input type="checkbox" name="consentCrossBorder" required className="mt-0.5 size-4 accent-brand-600" />
          <span>{dict.auth.consentCrossBorder}</span>
        </label>
        <label className="flex items-start gap-2.5">
          <input type="checkbox" name="consentLabor" required className="mt-0.5 size-4 accent-brand-600" />
          <span>{t.consentLabor}</span>
        </label>
      </div>
      {state?.error && <Alert tone="error">{t.errors[state.error as keyof typeof t.errors] ?? t.errors.invalid}</Alert>}
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.lg} w-full`}>
        {pending ? dict.common.loading : t.claim}
      </button>
    </form>
  );
}

/** 후보자: 송출기관 선택·위임 */
export function LaborDelegationForm({ agents, dict }: { agents: { id: string; label: string }[]; dict: Dictionary }) {
  const [state, action, pending] = useActionState(grantLaborDelegation, undefined);
  const t = dict.labor;
  if (agents.length === 0) return <p className="text-xs text-slate-500">{t.noAgents}</p>;
  return (
    <form action={action} className="space-y-2">
      {state?.error && <Alert tone="error">{t.errors[state.error as keyof typeof t.errors] ?? t.errors.invalid}</Alert>}
      <select name="orgId" required aria-label={t.chooseAgent} className={inputCls}>
        {agents.map((a) => (
          <option key={a.id} value={a.id}>
            {a.label}
          </option>
        ))}
      </select>
      <label className="flex items-start gap-2 text-xs text-slate-700">
        <input type="checkbox" name="consent" required className="mt-0.5 size-4 accent-brand-600" />
        <span>{t.consentLabor}</span>
      </label>
      <button disabled={pending} className={`${btn.base} ${btn.primary} h-8 px-3 text-xs`}>
        {t.delegate}
      </button>
    </form>
  );
}
