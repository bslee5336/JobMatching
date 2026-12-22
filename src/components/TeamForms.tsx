"use client";

import { useActionState } from "react";
import { acceptInvite, inviteMember } from "@/app/actions/team";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { LegalLinks } from "./AuthForms";
import { Alert, Field } from "./form";
import { btn, inputCls } from "./ui";

export function InviteForm({ dict }: { dict: Dictionary }) {
  const [state, action, pending] = useActionState(inviteMember, undefined);
  const t = dict.team;
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t.name}>
          <input name="name" required maxLength={100} className={inputCls} />
        </Field>
        <Field label={t.email}>
          <input name="email" type="email" required maxLength={200} className={inputCls} />
        </Field>
      </div>
      {state?.error && <Alert tone="error">{t.errors[state.error]}</Alert>}
      {state?.ok && state.mailed && <Alert tone="success">{t.mailed}</Alert>}
      {state?.ok && state.link && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
          <p className="text-amber-900">{t.copyLink}</p>
          <input readOnly value={state.link} onFocus={(e) => e.currentTarget.select()} className={`${inputCls} font-mono text-xs`} />
        </div>
      )}
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md}`}>
        {pending ? dict.common.loading : t.invite}
      </button>
    </form>
  );
}

export function JoinForm({ token, lang, dict }: { token: string; lang: string; dict: Dictionary }) {
  const [state, action, pending] = useActionState(acceptInvite, undefined);
  const t = dict.team;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="t" value={token} />
      <input type="hidden" name="lang" value={lang} />
      <Field label={dict.auth.password} hint={t.passwordHint}>
        <input name="password" type="password" required minLength={8} maxLength={200} autoComplete="new-password" className={inputCls} />
      </Field>
      <label className="flex items-start gap-3 text-sm text-slate-700">
        <input type="checkbox" name="consentPrivacy" required className="mt-1 size-4 accent-brand-600" />
        {dict.auth.consentPrivacy}
      </label>
      <label className="flex items-start gap-3 text-sm text-slate-700">
        <input type="checkbox" name="consentCrossBorder" required className="mt-1 size-4 accent-brand-600" />
        {dict.auth.consentCrossBorder}
      </label>
      <LegalLinks lang={lang} dict={dict} />
      {state?.error && <Alert tone="error">{t.joinErrors[state.error]}</Alert>}
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.lg} w-full`}>
        {pending ? dict.common.loading : t.join}
      </button>
    </form>
  );
}
