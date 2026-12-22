"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { saveOpportunity } from "@/app/actions/opportunities";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import {
  AGENCY_SCOPES,
  CONSULT_LANGS,
  CURRENCIES,
  EDU_LEVELS,
  JOB_CATEGORIES,
  KR_VISA_TYPES,
  STUDY_LEVELS,
  type OppTypeCode,
} from "@/lib/domain/catalog";
import { Alert, ChipGroup, Field, FormSection, Select, Toggle, optionsOf, textareaCls } from "./form";
import { btn, inputCls } from "./ui";

/** 폼 초기값: 모든 값을 문자열/배열로 전달 */
export type OppValues = Record<string, string | string[] | boolean>;

const str = (v: OppValues[string] | undefined) => (typeof v === "string" ? v : "");
const arr = (v: OppValues[string] | undefined) => (Array.isArray(v) ? v : []);

export function OpportunityForm({
  kind,
  lang,
  dict,
  id,
  values = {},
}: {
  kind: OppTypeCode;
  lang: Locale;
  dict: Dictionary;
  id?: string;
  values?: OppValues;
}) {
  const [state, action, pending] = useActionState(saveOpportunity, undefined);
  const [workCountry, setWorkCountry] = useState(str(values.workCountry) || "KR");
  const t = dict.orgOpp;
  const f = t.fields;
  const e = dict.enums;
  const currencyOptions = CURRENCIES.map((c) => ({ value: c, label: c }));
  const langOptions = optionsOf(CONSULT_LANGS, e.locale);
  const errors = dict.form.errors;

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="lang" value={lang} />
      {id && <input type="hidden" name="id" value={id} />}
      {(["ko", "vi", "en"] as const).map((l) => (
        <input key={l} type="hidden" name={`tr_${l}`} value={str(values[`tr_${l}`])} />
      ))}

      <FormSection title={t.sections.basic}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={f.title} className="sm:col-span-2">
            <input name="title" required minLength={2} maxLength={200} defaultValue={str(values.title)} className={inputCls} />
          </Field>

          {kind === "JOB" && (
            <>
              <Field label={f.category}>
                <Select name="category" required options={optionsOf(JOB_CATEGORIES, e.jobCategory)} defaultValue={str(values.category)} />
              </Field>
              <Field label={f.workCountry}>
                <span className="relative block">
                  <select
                    name="workCountry"
                    value={workCountry}
                    onChange={(ev) => setWorkCountry(ev.target.value)}
                    className={`${inputCls} appearance-none`}
                  >
                    <option value="KR">{dict.countries.KR}</option>
                    <option value="VN">{dict.countries.VN}</option>
                  </select>
                </span>
              </Field>
              <Field label={f.region}>
                <input name="region" required maxLength={100} defaultValue={str(values.region)} className={inputCls} />
              </Field>
            </>
          )}

          {kind === "UNIV_PROGRAM" && (
            <>
              <Field label={f.level}>
                <Select name="level" required options={optionsOf(STUDY_LEVELS, e.studyLevel)} defaultValue={str(values.level) || "LANG"} />
              </Field>
              <Field label={f.major}>
                <input name="major" maxLength={100} defaultValue={str(values.major)} className={inputCls} />
              </Field>
              <Field label={f.intake}>
                <input name="intake" required pattern="\d{4}-(0[1-9]|1[0-2])" placeholder={f.intakePh} defaultValue={str(values.intake)} className={inputCls} />
              </Field>
              <Field label={f.durationWeeks}>
                <input name="durationWeeks" type="number" min={0} defaultValue={str(values.durationWeeks)} className={inputCls} />
              </Field>
            </>
          )}

          {kind === "AGENCY_SERVICE" && (
            <div className="space-y-5 sm:col-span-2">
              <ChipGroup name="levels" label={f.levels} options={optionsOf(STUDY_LEVELS, e.studyLevel)} selected={arr(values.levels)} />
              <ChipGroup name="scope" label={f.scope} options={optionsOf(AGENCY_SCOPES, e.agencyScope)} selected={arr(values.scope)} />
            </div>
          )}
        </div>
      </FormSection>

      {kind === "JOB" && (
        <>
          <FormSection title={t.sections.requirements}>
            <div className="space-y-5">
              {workCountry === "KR" && (
                <div>
                  <ChipGroup name="visaTypes" label={f.visaTypes} options={KR_VISA_TYPES.map((v) => ({ value: v, label: v }))} selected={arr(values.visaTypes)} />
                  <p className="mt-2 text-xs text-slate-500">{f.visaHint}</p>
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label={f.minEdu}>
                  <Select name="minEdu" options={optionsOf(EDU_LEVELS, e.edu)} defaultValue={str(values.minEdu)} placeholder={f.none} />
                </Field>
                <Field label={f.minExperienceMonths}>
                  <input name="minExperienceMonths" type="number" min={0} defaultValue={str(values.minExperienceMonths)} className={inputCls} />
                </Field>
                <Field label={f.minTopik}>
                  <input name="minTopik" type="number" min={0} max={6} defaultValue={str(values.minTopik)} className={inputCls} />
                </Field>
              </div>
            </div>
          </FormSection>
          <FormSection title={t.sections.conditions}>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={f.salaryMin}>
                <input name="salaryMin" type="number" min={0} required defaultValue={str(values.salaryMin)} className={inputCls} />
              </Field>
              <Field label={f.salaryMax}>
                <input name="salaryMax" type="number" min={0} defaultValue={str(values.salaryMax)} className={inputCls} />
              </Field>
              <Field label={f.currency}>
                <Select name="currency" options={currencyOptions} defaultValue={str(values.currency) || (workCountry === "KR" ? "KRW" : "VND")} />
              </Field>
              <div className="sm:col-span-3">
                <Toggle name="housing" label={f.housing} defaultChecked={values.housing === true} />
              </div>
            </div>
          </FormSection>
        </>
      )}

      {kind === "AGENCY_SERVICE" && (
        <FormSection title={t.sections.fee}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={f.feeAmount} hint={f.feeHint}>
              <input name="feeAmount" type="number" min={0} required defaultValue={str(values.feeAmount)} className={inputCls} />
            </Field>
            <Field label={f.feeCurrency}>
              <Select name="feeCurrency" options={currencyOptions} defaultValue={str(values.feeCurrency) || "VND"} />
            </Field>
            <div className="sm:col-span-2">
              <ChipGroup name="consultLangs" label={f.consultLangs} options={langOptions} selected={arr(values.consultLangs)} />
            </div>
            <Field label={f.branches} hint={dict.form.commaHint}>
              <input name="branches" placeholder={f.branchesPh} defaultValue={str(values.branches)} className={inputCls} />
            </Field>
            <div className="flex items-end pb-3">
              <Toggle name="online" label={f.online} defaultChecked={values.online !== false} />
            </div>
          </div>
        </FormSection>
      )}

      {kind === "UNIV_PROGRAM" && (
        <>
          <FormSection title={t.sections.requirements}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={f.minEdu}>
                <Select name="minEdu" options={optionsOf(EDU_LEVELS, e.edu)} defaultValue={str(values.minEdu)} placeholder={f.none} />
              </Field>
              <Field label={f.minTopik}>
                <input name="minTopik" type="number" min={0} max={6} defaultValue={str(values.minTopik)} className={inputCls} />
              </Field>
              <Field label={f.minIelts}>
                <input name="minIelts" type="number" min={0} max={9} step={0.5} defaultValue={str(values.minIelts)} className={inputCls} />
              </Field>
              <Field label={f.minGpa}>
                <input name="minGpa" type="number" min={0} max={4.5} step={0.01} defaultValue={str(values.minGpa)} className={inputCls} />
              </Field>
            </div>
          </FormSection>
          <FormSection title={t.sections.costs}>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={f.tuitionKrwPerSem}>
                <input name="tuitionKrwPerSem" type="number" min={0} required defaultValue={str(values.tuitionKrwPerSem)} className={inputCls} />
              </Field>
              <Field label={f.dormKrwPerSem}>
                <input name="dormKrwPerSem" type="number" min={0} defaultValue={str(values.dormKrwPerSem)} className={inputCls} />
              </Field>
              <Field label={f.minFundsUsd}>
                <input name="minFundsUsd" type="number" min={0} defaultValue={str(values.minFundsUsd)} className={inputCls} />
              </Field>
              <div className="sm:col-span-3">
                <Toggle name="acceptsAgencyApplications" label={f.acceptsAgencyApplications} defaultChecked={values.acceptsAgencyApplications !== false} />
              </div>
            </div>
          </FormSection>
        </>
      )}

      {kind !== "AGENCY_SERVICE" && (
        <FormSection title={dict.deadline.section}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={dict.deadline.closesAt} hint={dict.deadline.closesHint}>
              <input name="closesAt" type="date" defaultValue={str(values.closesAt)} className={inputCls} />
            </Field>
            <Field label={dict.deadline.headcount}>
              <input name="headcount" type="number" min={1} max={9999} defaultValue={str(values.headcount)} className={inputCls} />
            </Field>
          </div>
        </FormSection>
      )}

      <FormSection title={t.sections.description}>
        <div className="space-y-4">
          <Field label={f.description}>
            <textarea name="description" required={kind !== "UNIV_PROGRAM"} minLength={kind !== "UNIV_PROGRAM" ? 10 : undefined} maxLength={5000} defaultValue={str(values.description)} className={`${textareaCls} min-h-40`} />
          </Field>
          <Field label={f.descLang} className="max-w-xs">
            <Select name="descLang" options={langOptions} defaultValue={str(values.descLang) || lang} />
          </Field>
        </div>
      </FormSection>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {state?.error && <Alert tone="error">{errors[state.error as keyof typeof errors] ?? errors.invalid}</Alert>}
        <Link href={`/${lang}/org/opportunities`} className={`${btn.base} ${btn.ghost} ${btn.md}`}>
          {dict.form.cancel}
        </Link>
        <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md} min-w-28`}>
          {pending ? dict.form.saving : dict.form.save}
        </button>
      </div>
    </form>
  );
}
