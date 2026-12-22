"use client";

import Link from "next/link";
import { useActionState } from "react";
import { confirmEmailChange, decideEmailChange, requestEmailChange } from "@/app/actions/email";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Alert, Field } from "./form";
import { btn, inputCls } from "./ui";

export function EmailForm({ dict }: { dict: Dictionary }) {
  const [state, action, pending] = useActionState(requestEmailChange, undefined);
  const t = dict.emailChange;
  if (state?.ok) return <Alert tone="success">{state.ok === "mailed" ? t.mailed : t.queued}</Alert>;
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.newEmail}>
          <input name="email" type="email" required maxLength={200} autoComplete="off" className={inputCls} />
        </Field>
        <Field label={dict.account.currentPassword}>
          <input name="password" type="password" required autoComplete="current-password" className={inputCls} />
        </Field>
      </div>
      {state?.error && <Alert tone="error">{t.errors[state.error]}</Alert>}
      <button disabled={pending} className={`${btn.base} ${btn.secondary} ${btn.md}`}>
        {pending ? dict.common.loading : t.submit}
      </button>
    </form>
  );
}

export function ConfirmEmailForm({ token, email, lang, dict }: { token: string; email: string | null; lang: string; dict: Dictionary }) {
  const [state, action, pending] = useActionState(confirmEmailChange, undefined);
  const t = dict.emailChange;
  if (state?.ok)
    return (
      <div className="space-y-5">
        <Alert tone="success">{t.done}</Alert>
        <Link href={`/${lang}/login`} className={`${btn.base} ${btn.primary} ${btn.lg} w-full`}>
          {dict.common.login}
        </Link>
      </div>
    );
  if (!email) return <Alert tone="error">{t.errors.expired}</Alert>;
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="t" value={token} />
      <p className="text-sm text-slate-600">{t.confirmHelp}</p>
      <p className="font-semibold break-all">{email}</p>
      {state?.error && <Alert tone="error">{t.errors[state.error]}</Alert>}
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.lg} w-full`}>
        {pending ? dict.common.loading : t.confirm}
      </button>
    </form>
  );
}

export function EmailDecisionForm({ id, dict }: { id: string; dict: Dictionary }) {
  const [state, action, pending] = useActionState(decideEmailChange, undefined);
  const t = dict.emailChange;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <input name="note" maxLength={300} placeholder={dict.account.verifyNotePh} aria-label={dict.account.verifyNotePh} className={`${inputCls} max-w-sm`} />
      <div className="flex gap-2">
        <button name="decision" value="APPROVE" disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md}`}>
          {t.approve}
        </button>
        <button name="decision" value="REJECT" disabled={pending} className={`${btn.base} ${btn.secondary} ${btn.md}`}>
          {t.reject}
        </button>
      </div>
      {state?.error && <Alert tone="error">{state.error === "invalid" ? t.noteNeeded : t.errors[state.error]}</Alert>}
    </form>
  );
}
