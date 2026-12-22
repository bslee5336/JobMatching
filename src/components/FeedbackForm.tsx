"use client";

import { useActionState, useState } from "react";
import { sendFeedback } from "@/app/actions/feedback";
import { FEEDBACK_KINDS } from "@/lib/domain/feedback";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Alert, Field, textareaCls } from "./form";
import { btn, inputCls } from "./ui";

export function FeedbackForm({ lang, from, guest, dict }: { lang: string; from: string; guest: boolean; dict: Dictionary }) {
  const [state, action, pending] = useActionState(sendFeedback, undefined);
  // 오류가 나도 쓴 내용이 남도록 직접 관리한다
  const [kind, setKind] = useState<string>("BUG");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const t = dict.feedback;
  if (state?.ok) return <Alert tone="success">{guest ? t.sentGuest : t.sent}</Alert>;
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="from" value={from} />
      <div className="absolute -left-[9999px]" aria-hidden="true">
        <input name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-slate-700">{t.kindLabel}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {FEEDBACK_KINDS.map((k) => (
            <label key={k} className="flex cursor-pointer items-center gap-3 rounded-xl border bg-white px-4 py-3 text-sm has-checked:border-brand-500 has-checked:bg-brand-50">
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="size-4 accent-brand-600" />
              {t.kinds[k]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={t.message}>
        <textarea name="message" value={message} onChange={(e) => setMessage(e.target.value)} required minLength={5} maxLength={3000} rows={6} placeholder={t.messagePh} className={textareaCls} />
      </Field>
      {guest && (
        <Field label={t.email}>
          <input name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} autoComplete="email" className={inputCls} />
        </Field>
      )}
      <p className="text-xs text-slate-500">{t.caution}</p>
      {state?.error && <Alert tone="error">{t.errors[state.error]}</Alert>}
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.lg} w-full sm:w-auto`}>
        {pending ? dict.common.loading : t.send}
      </button>
    </form>
  );
}
