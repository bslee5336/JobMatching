"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { sendInquiry } from "@/app/actions/inquiry";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Alert, Field, textareaCls } from "./form";
import { btn, inputCls } from "./ui";

export function InquiryForm({ orgType, lang, dict }: { orgType: string; lang: string; dict: Dictionary }) {
  const [state, action, pending] = useActionState(sendInquiry, undefined);
  // 오류가 나도 쓴 내용이 남도록 직접 관리한다 (폼은 제출 뒤 초기화된다)
  const [v, setV] = useState({ orgName: "", name: "", email: "", phone: "", message: "" });
  const t = dict.recruit;
  const bind = (k: keyof typeof v) => ({ name: k, value: v[k], onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }) });
  if (state?.ok) return <Alert tone="success">{t.sent}</Alert>;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="orgType" value={orgType} />
      <input type="hidden" name="lang" value={lang} />
      <div className="absolute -left-[9999px]" aria-hidden="true">
        <input name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.orgName}>
          <input {...bind("orgName")} required maxLength={200} autoComplete="organization" className={inputCls} />
        </Field>
        <Field label={t.name}>
          <input {...bind("name")} required maxLength={100} autoComplete="name" className={inputCls} />
        </Field>
        <Field label={dict.auth.email}>
          <input {...bind("email")} type="email" required maxLength={200} autoComplete="email" className={inputCls} />
        </Field>
        <Field label={t.phone}>
          <input {...bind("phone")} type="tel" maxLength={40} autoComplete="tel" className={inputCls} />
        </Field>
      </div>
      <Field label={t.message}>
        <textarea {...bind("message")} required minLength={5} maxLength={3000} rows={5} className={textareaCls} />
      </Field>
      <label className="flex items-start gap-3 text-sm text-slate-700">
        <input type="checkbox" name="consent" required className="mt-0.5 size-4 accent-brand-600" />
        <span>
          {t.consent}{" "}
          <Link href={`/${lang}/privacy`} target="_blank" className="text-brand-700 underline">
            {dict.account.privacy}
          </Link>
        </span>
      </label>
      {state?.error && <Alert tone="error">{t.errors[state.error]}</Alert>}
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.lg} w-full sm:w-auto`}>
        {pending ? dict.common.loading : t.send}
      </button>
    </form>
  );
}
