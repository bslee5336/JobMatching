"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { login, signup, type AuthState } from "@/app/actions/auth";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Icon, btn, inputCls as input, type IconName } from "./ui";

const button = `${btn.base} ${btn.primary} ${btn.lg} w-full`;

function ErrorBox({ state, t }: { state: AuthState; t: Dictionary["auth"] }) {
  if (!state?.error) return null;
  return (
    <p role="alert" className="flex items-center gap-2 rounded-xl border border-red-100 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
      <Icon name="x" className="size-4 shrink-0" />
      {t.errors[state.error]}
    </p>
  );
}

export function LegalLinks({ lang, dict }: { lang: string; dict: Dictionary }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
      <Link href={`/${lang}/terms`} target="_blank" className="text-brand-700 hover:underline">
        {dict.account.terms}
      </Link>
      <Link href={`/${lang}/privacy`} target="_blank" className="text-brand-700 hover:underline">
        {dict.account.privacy}
      </Link>
    </p>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5 text-sm">
      <span className="font-medium text-slate-700">{label}</span>
      {children}
    </label>
  );
}

export function LoginForm({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const [state, action, pending] = useActionState(login, undefined);
  const t = dict.auth;
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="lang" value={lang} />
      <Field label={t.email}>
        <input name="email" type="email" required autoComplete="email" className={input} />
      </Field>
      <Field label={t.passwordLogin}>
        <input name="password" type="password" required autoComplete="current-password" className={input} />
      </Field>
      <p className="text-right text-sm">
        <Link href={`/${lang}/forgot`} className="text-slate-600 hover:text-brand-700 hover:underline">
          {dict.account.forgotTitle}
        </Link>
      </p>
      <ErrorBox state={state} t={t} />
      <button disabled={pending} className={button}>
        {pending ? dict.common.loading : t.loginTitle}
      </button>
      <p className="text-center text-sm text-slate-600">
        {t.noAccount}{" "}
        <Link href={`/${lang}/signup`} className="font-semibold text-brand-700 hover:underline">
          {dict.common.signup}
        </Link>
      </p>
    </form>
  );
}

const ROLES = ["CANDIDATE", "COMPANY", "STUDY_AGENCY", "UNIVERSITY", "LABOR_AGENT"] as const;
const ROLE_ICONS: Record<(typeof ROLES)[number], IconName> = {
  CANDIDATE: "user",
  COMPANY: "building",
  STUDY_AGENCY: "users",
  UNIVERSITY: "graduation",
  LABOR_AGENT: "plane",
};
type RoleKey = (typeof ROLES)[number];

/** 등록 요청 링크로 왔을 때 미리 채울 기관 정보 (공개 데이터) */
export type SignupPrefill = { token: string; role: "COMPANY" | "UNIVERSITY"; orgNameKo: string; orgNameLocal: string; country: "KR" | "VN"; region: string; bizRegNo: string };

export function SignupForm({ lang, dict, ticket, prefill }: { lang: Locale; dict: Dictionary; ticket: string; prefill?: SignupPrefill }) {
  const [state, action, pending] = useActionState(signup, undefined);
  const [role, setRole] = useState<RoleKey>(prefill?.role ?? "CANDIDATE");
  const t = dict.auth;
  // 오류가 나도 쓴 내용이 남도록 직접 관리한다 (폼은 제출 뒤 초기화된다). 비밀번호는 다시 쓰게 둔다
  const [v, setV] = useState({
    name: "",
    email: "",
    orgNameKo: prefill?.orgNameKo ?? "",
    orgNameLocal: prefill?.orgNameLocal ?? "",
    country: prefill?.country ?? "VN",
    region: prefill?.region ?? "",
    bizRegNo: prefill?.bizRegNo ?? "",
    agencyLicenseNo: "",
  });
  const bind = (k: keyof typeof v) => ({ name: k, value: v[k], onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }) });
  const isOrg = role !== "CANDIDATE";
  const needsLicense = role === "STUDY_AGENCY" || role === "LABOR_AGENT";

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="ticket" value={state?.ticket ?? ticket} />
      <div className="absolute -left-[9999px]" aria-hidden="true">
        <input name="website" tabIndex={-1} autoComplete="off" />
      </div>
      {prefill && <input type="hidden" name="lead" value={prefill.token} />}
      {prefill && <p className="rounded-xl bg-brand-50 px-3.5 py-2.5 text-sm text-brand-800">{dict.leads.signupPrefilled}</p>}

      <fieldset className="space-y-2">
        <legend className="mb-3 text-sm font-semibold text-slate-700">{t.roleQuestion}</legend>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {ROLES.map((r) => (
            <label
              key={r}
              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm transition ${
                role === r
                  ? "border-brand-500 bg-brand-50/60 ring-4 ring-brand-100"
                  : "bg-white hover:border-slate-300"
              } ${r === "CANDIDATE" ? "sm:col-span-2" : ""}`}
            >
              <input
                type="radio"
                name="role"
                value={r}
                checked={role === r}
                onChange={() => setRole(r)}
                className="sr-only"
              />
              <span
                className={`grid size-9 shrink-0 place-items-center rounded-lg ${
                  role === r ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                <Icon name={ROLE_ICONS[r]} className="size-[18px]" />
              </span>
              <span>
                <span className="block font-semibold text-slate-900">{dict.roles[r].label}</span>
                <span className="mt-0.5 block text-slate-500">{dict.roles[r].desc}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-4">
        <Field label={t.name}>
          <input {...bind("name")} required maxLength={100} autoComplete="name" className={input} />
        </Field>
        <Field label={t.email}>
          <input {...bind("email")} type="email" required autoComplete="email" className={input} />
        </Field>
        <Field label={t.password}>
          <input name="password" type="password" required minLength={8} autoComplete="new-password" className={input} />
        </Field>
      </div>

      {isOrg && (
        <fieldset className="space-y-4 rounded-2xl border bg-slate-50/70 p-5">
          <legend className="px-1 text-sm font-semibold text-slate-700">{t.orgSection}</legend>
          <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
            <Icon name="clock" className="mt-0.5 size-4 shrink-0 text-amber-600" />
            {t.orgPendingInfo}
          </p>
          <Field label={t.orgNameKo}>
            <input {...bind("orgNameKo")} required className={input} />
          </Field>
          <Field label={t.orgNameLocal}>
            <input {...bind("orgNameLocal")} className={input} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.country}>
              <select {...bind("country")} className={input}>
                <option value="VN">{dict.countries.VN}</option>
                <option value="KR">{dict.countries.KR}</option>
              </select>
            </Field>
            <Field label={t.region}>
              <input {...bind("region")} required className={input} />
            </Field>
          </div>
          <Field label={t.bizRegNo}>
            <input {...bind("bizRegNo")} required minLength={3} className={input} />
          </Field>
          {needsLicense && (
            <Field label={t.agencyLicenseNo}>
              <input {...bind("agencyLicenseNo")} required className={input} />
            </Field>
          )}
        </fieldset>
      )}

      <div className="space-y-2.5 rounded-xl border p-4 text-sm text-slate-700">
        <label className="flex items-start gap-2.5">
          <input type="checkbox" name="consentPrivacy" required className="mt-0.5 size-4 accent-brand-600" />
          <span>{t.consentPrivacy}</span>
        </label>
        <label className="flex items-start gap-2.5">
          <input type="checkbox" name="consentCrossBorder" required className="mt-0.5 size-4 accent-brand-600" />
          <span>{t.consentCrossBorder}</span>
        </label>
        <LegalLinks lang={lang} dict={dict} />
      </div>

      <ErrorBox state={state} t={t} />
      <button disabled={pending} className={button}>
        {pending ? dict.common.loading : t.signupTitle}
      </button>
      <p className="text-center text-sm text-slate-600">
        {t.haveAccount}{" "}
        <Link href={`/${lang}/login`} className="font-semibold text-brand-700 hover:underline">
          {dict.common.login}
        </Link>
      </p>
    </form>
  );
}
