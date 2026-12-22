"use client";

import Link from "next/link";
import { useActionState } from "react";
import { changePassword, deleteAccount, issueResetLink, requestPasswordReset, resetPassword } from "@/app/actions/account";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Alert, Field } from "./form";
import { btn, inputCls } from "./ui";

function NewPassword({ dict }: { dict: Dictionary }) {
  const t = dict.account;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={t.newPassword} hint={dict.team.passwordHint}>
        <input name="password" type="password" required minLength={8} maxLength={200} autoComplete="new-password" className={inputCls} />
      </Field>
      <Field label={t.confirmPassword}>
        <input name="confirm" type="password" required minLength={8} maxLength={200} autoComplete="new-password" className={inputCls} />
      </Field>
    </div>
  );
}

export function PasswordForm({ dict }: { dict: Dictionary }) {
  const [state, action, pending] = useActionState(changePassword, undefined);
  const t = dict.account;
  return (
    <form action={action} className="space-y-4">
      <Field label={t.currentPassword}>
        <input name="current" type="password" required autoComplete="current-password" className={inputCls} />
      </Field>
      <NewPassword dict={dict} />
      {state?.error && <Alert tone="error">{t.errors[state.error]}</Alert>}
      {state?.ok && <Alert tone="success">{t.passwordChanged}</Alert>}
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md}`}>
        {pending ? dict.common.loading : t.changePassword}
      </button>
    </form>
  );
}

export function ForgotForm({ lang, dict }: { lang: string; dict: Dictionary }) {
  const [state, action, pending] = useActionState(requestPasswordReset, undefined);
  const t = dict.account;
  if (state?.ok) return <Alert tone="success">{t.forgotDone}</Alert>;
  return (
    <form action={action} className="space-y-5">
      <p className="text-sm text-slate-600">{t.forgotHelp}</p>
      <Field label={dict.auth.email}>
        <input name="email" type="email" required maxLength={200} autoComplete="email" className={inputCls} />
      </Field>
      {state?.error && <Alert tone="error">{t.errors[state.error]}</Alert>}
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.lg} w-full`}>
        {pending ? dict.common.loading : t.forgotSubmit}
      </button>
      <p className="text-center text-sm">
        <Link href={`/${lang}/login`} className="font-semibold text-brand-700 hover:underline">
          {t.backToLogin}
        </Link>
      </p>
    </form>
  );
}

export function ResetForm({ lang, dict, token, valid }: { lang: string; dict: Dictionary; token: string; valid: boolean }) {
  const [state, action, pending] = useActionState(resetPassword, undefined);
  const t = dict.account;
  if (state?.ok)
    return (
      <div className="space-y-5">
        <Alert tone="success">{t.resetDone}</Alert>
        <Link href={`/${lang}/login`} className={`${btn.base} ${btn.primary} ${btn.lg} w-full`}>
          {dict.common.login}
        </Link>
      </div>
    );
  if (!valid)
    return (
      <div className="space-y-5">
        <Alert tone="error">{t.errors.expired}</Alert>
        <Link href={`/${lang}/forgot`} className={`${btn.base} ${btn.secondary} ${btn.lg} w-full`}>
          {t.forgotTitle}
        </Link>
      </div>
    );
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="t" value={token} />
      <NewPassword dict={dict} />
      {state?.error && <Alert tone="error">{t.errors[state.error]}</Alert>}
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.lg} w-full`}>
        {pending ? dict.common.loading : t.resetSubmit}
      </button>
    </form>
  );
}

export function DeleteAccountForm({ lang, dict }: { lang: string; dict: Dictionary }) {
  const [state, action, pending] = useActionState(deleteAccount, undefined);
  const t = dict.account;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="lang" value={lang} />
      <Field label={t.currentPassword}>
        <input name="password" type="password" required autoComplete="current-password" className={inputCls} />
      </Field>
      <label className="flex items-start gap-3 text-sm text-slate-700">
        <input type="checkbox" name="confirm" required className="mt-0.5 size-4 accent-red-600" />
        {t.deleteConfirm}
      </label>
      {state?.error && <Alert tone="error">{t.errors[state.error]}</Alert>}
      <button disabled={pending} className={`${btn.base} ${btn.danger} ${btn.md}`}>
        {pending ? dict.common.loading : t.deleteButton}
      </button>
    </form>
  );
}

export function IssueResetForm({ id, issued, dict }: { id: string; issued: boolean; dict: Dictionary }) {
  const [state, action, pending] = useActionState(issueResetLink, undefined);
  const t = dict.account;
  if (state?.ok && state.link)
    return (
      <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
        <p className="text-amber-900">{t.linkOnce}</p>
        <input readOnly value={state.link} onFocus={(e) => e.currentTarget.select()} className={`${inputCls} font-mono text-xs`} />
      </div>
    );
  if (issued) return <p className="text-xs text-slate-500">{t.linkIssuedHelp}</p>;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <div className="flex flex-wrap gap-2">
        <input name="note" required minLength={2} maxLength={300} placeholder={t.verifyNotePh} aria-label={t.verifyNotePh} className={`${inputCls} max-w-sm flex-1`} />
        <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md} h-11`}>
          {t.makeLink}
        </button>
      </div>
      {state?.error && <Alert tone="error">{t.errors[state.error]}</Alert>}
    </form>
  );
}
