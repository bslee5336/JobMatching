"use client";

import { useActionState } from "react";
import { addLanguageScore, saveProfile } from "@/app/actions/profile";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { CURRENCIES, EDU_LEVELS, GOALS, JOB_CATEGORIES, KR_GRAD_LEVELS, LANGUAGE_TESTS, STUDY_LEVELS } from "@/lib/domain/catalog";
import { Alert, ChipGroup, Field, FormSection, Select, optionsOf, textareaCls } from "./form";
import { btn, inputCls } from "./ui";

export type ProfileFormValues = {
  name: string;
  birthDate: string;
  residence: string;
  phone: string;
  summary: string;
  highestEdu: string;
  experienceMonths: string;
  skills: string;
  goals: string[];
  workCountries: string[];
  jobCategories: string[];
  minSalary: string;
  salaryCurrency: string;
  currentVisa: string;
  studyLevels: string[];
  majors: string;
  intake: string;
  budgetKrwPerYear: string;
  provableFundsUsd: string;
  gpa: string;
  krGradUniversity: string;
  krGradLevel: string;
  krGradDate: string;
};

export function ProfileForm({ values, dict }: { values: ProfileFormValues; dict: Dictionary }) {
  const [state, action, pending] = useActionState(saveProfile, undefined);
  const t = dict.profile;
  const f = t.fields;
  const e = dict.enums;

  return (
    <form action={action} className="space-y-5">
      <FormSection title={t.sections.basic}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={f.name}>
            <input name="name" required maxLength={100} defaultValue={values.name} className={inputCls} />
          </Field>
          <Field label={f.birthDate}>
            <input name="birthDate" type="date" defaultValue={values.birthDate} className={inputCls} />
          </Field>
          <Field label={f.residence}>
            <input name="residence" maxLength={100} defaultValue={values.residence} placeholder={f.residencePh} className={inputCls} />
          </Field>
          <Field label={f.phone}>
            <input name="phone" type="tel" maxLength={30} defaultValue={values.phone} className={inputCls} />
          </Field>
          <Field label={f.summary} hint={f.summaryHint} className="sm:col-span-2">
            <textarea name="summary" maxLength={2000} defaultValue={values.summary} className={textareaCls} />
          </Field>
        </div>
      </FormSection>

      <FormSection title={t.sections.goals}>
        <ChipGroup name="goals" label={t.sections.goals} options={optionsOf(GOALS, e.goal)} selected={values.goals} />
      </FormSection>

      <FormSection title={t.sections.education}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={f.highestEdu}>
            <Select name="highestEdu" options={optionsOf(EDU_LEVELS, e.edu)} defaultValue={values.highestEdu} placeholder="—" />
          </Field>
          <Field label={f.experienceMonths}>
            <input name="experienceMonths" type="number" min={0} max={600} defaultValue={values.experienceMonths} className={inputCls} />
          </Field>
          <Field label={f.skills} hint={dict.form.commaHint} className="sm:col-span-2">
            <input name="skills" defaultValue={values.skills} placeholder={f.skillsPh} className={inputCls} />
          </Field>
        </div>
      </FormSection>

      <FormSection title={t.sections.job}>
        <div className="space-y-5">
          <ChipGroup
            name="workCountries"
            label={f.workCountries}
            options={[
              { value: "KR", label: dict.countries.KR },
              { value: "VN", label: dict.countries.VN },
            ]}
            selected={values.workCountries}
          />
          <ChipGroup name="jobCategories" label={f.jobCategories} options={optionsOf(JOB_CATEGORIES, e.jobCategory)} selected={values.jobCategories} />
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={f.minSalary}>
              <input name="minSalary" type="number" min={0} defaultValue={values.minSalary} className={inputCls} />
            </Field>
            <Field label={f.salaryCurrency}>
              <Select name="salaryCurrency" options={CURRENCIES.map((c) => ({ value: c, label: c }))} defaultValue={values.salaryCurrency} placeholder="—" />
            </Field>
            <Field label={f.currentVisa}>
              <input name="currentVisa" maxLength={20} defaultValue={values.currentVisa} placeholder={f.currentVisaPh} className={inputCls} />
            </Field>
          </div>
        </div>
      </FormSection>

      <FormSection title={t.sections.study}>
        <div className="space-y-5">
          <ChipGroup name="studyLevels" label={f.studyLevels} options={optionsOf(STUDY_LEVELS, e.studyLevel)} selected={values.studyLevels} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={f.majors} hint={dict.form.commaHint}>
              <input name="majors" defaultValue={values.majors} placeholder={f.majorsPh} className={inputCls} />
            </Field>
            <Field label={f.intake}>
              <input name="intake" maxLength={20} defaultValue={values.intake} placeholder={f.intakePh} className={inputCls} />
            </Field>
            <Field label={f.budgetKrwPerYear}>
              <input name="budgetKrwPerYear" type="number" min={0} defaultValue={values.budgetKrwPerYear} className={inputCls} />
            </Field>
            <Field label={f.provableFundsUsd}>
              <input name="provableFundsUsd" type="number" min={0} defaultValue={values.provableFundsUsd} className={inputCls} />
            </Field>
            <Field label={f.gpa}>
              <input name="gpa" type="number" min={0} max={4.5} step={0.01} defaultValue={values.gpa} className={inputCls} />
            </Field>
          </div>
        </div>
      </FormSection>

      <FormSection title={t.sections.krGrad}>
        <p className="mb-4 text-sm text-slate-600">{dict.grad.profileHelp}</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={dict.grad.university}>
            <input name="krGradUniversity" maxLength={200} defaultValue={values.krGradUniversity} className={inputCls} />
          </Field>
          <Field label={dict.grad.level}>
            <Select name="krGradLevel" options={optionsOf(KR_GRAD_LEVELS, e.edu)} defaultValue={values.krGradLevel} placeholder="—" />
          </Field>
          <Field label={dict.grad.date} hint={dict.grad.dateHint}>
            <input name="krGradDate" type="month" defaultValue={values.krGradDate} className={inputCls} />
          </Field>
        </div>
      </FormSection>

      <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-end gap-3 rounded-2xl border bg-white/90 p-3 shadow-float backdrop-blur">
        {state?.error && <Alert tone="error">{dict.form.errors[state.error as keyof typeof dict.form.errors] ?? dict.form.errors.invalid}</Alert>}
        {state?.ok && !pending && <Alert tone="success">{dict.cv.profileSaved}</Alert>}
        <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md} min-w-28`}>
          {pending ? dict.form.saving : dict.form.save}
        </button>
      </div>
    </form>
  );
}

export function LanguageScoreForm({ dict }: { dict: Dictionary }) {
  const [state, action, pending] = useActionState(addLanguageScore, undefined);
  const f = dict.profile.fields;
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
        <Field label={f.test}>
          <Select name="test" options={optionsOf(LANGUAGE_TESTS, dict.enums.langTest)} defaultValue="TOPIK_II" required />
        </Field>
        <Field label={f.value}>
          <input name="value" type="number" min={0} max={120} step={0.5} required className={inputCls} />
        </Field>
        <Field label={f.takenAt}>
          <input name="takenAt" type="date" required className={inputCls} />
        </Field>
        <button disabled={pending} className={`${btn.base} ${btn.secondary} h-11 px-4 text-sm`}>
          {dict.profile.addScore}
        </button>
      </div>
      <p className="text-xs text-slate-500">{f.valueHint}</p>
      {state?.error && <Alert tone="error">{dict.form.errors.invalid}</Alert>}
    </form>
  );
}
