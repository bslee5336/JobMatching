"use client";

import { useActionState } from "react";
import { addFeed, importIeqas, reviewLead } from "@/app/actions/leads";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { LeadAction } from "@/lib/domain/leads";
import { Alert, Field, Select, textareaCls } from "./form";
import { btn, inputCls } from "./ui";

const small = `${btn.base} h-9 px-3 text-xs`;

export function LeadReview({ id, kind, actions, lang, dict, categories }: { id: string; kind: string; actions: LeadAction[]; lang: string; dict: Dictionary; categories: { value: string; label: string }[] }) {
  const [state, action, pending] = useActionState(reviewLead, undefined);
  const t = dict.leads;
  return (
    <div className="space-y-2">
      {actions.length > 0 && (
        <form action={action} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="lang" value={lang} />
          {actions.map((a) => (
            <span key={a} className="contents">
              {a === "DRAFT" && (
                <span className="w-44">
                <select name="category" aria-label={t.category} defaultValue="" className={`${inputCls} h-9`}>
                  <option value="">{t.category}</option>
                  {categories.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                </span>
              )}
              <button name="action" value={a} disabled={pending} className={`${small} ${a === "APPROVE" || a === "DRAFT" ? btn.primary : btn.secondary}`}>
                {a === "APPROVE" && kind === "NEWS" ? t.actions.APPROVE_NEWS : t.actions[a]}
              </button>
            </span>
          ))}
        </form>
      )}
      {state?.error && <Alert tone="error">{t.errors[state.error]}</Alert>}
      {state?.done && <Alert tone="success">{t.done[state.done]}</Alert>}
      {state?.message && <textarea readOnly rows={5} aria-label={t.actions.INVITE} defaultValue={state.message} key={state.link} onFocus={(e) => e.currentTarget.select()} className={textareaCls} />}
    </div>
  );
}

export function FeedForm({ dict }: { dict: Dictionary }) {
  const [state, action, pending] = useActionState(addFeed, undefined);
  const t = dict.leads;
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.feedName}>
          <input name="name" required maxLength={100} className={inputCls} />
        </Field>
        <Field label={t.feedKeywords}>
          <input name="keywords" maxLength={500} className={inputCls} />
        </Field>
        <Field label={t.feedUrl} className="sm:col-span-2">
          <input name="url" type="url" required maxLength={2000} placeholder="https://" className={inputCls} />
        </Field>
      </div>
      {state?.error && (
        <Alert tone="error">
          {t.feedErrors[state.error]} {state.detail}
        </Alert>
      )}
      {state?.ok !== undefined && <Alert tone="success">{t.feedAdded.replace("{n}", String(state.ok))}</Alert>}
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md}`}>
        {pending ? dict.common.loading : t.feedAdd}
      </button>
    </form>
  );
}

export function IeqasForm({ dict }: { dict: Dictionary }) {
  const [state, action, pending] = useActionState(importIeqas, undefined);
  const t = dict.leads;
  return (
    <form action={action} className="space-y-4">
      <Field label={t.track} className="max-w-xs">
        <Select name="track" options={[{ value: "DEGREE", label: t.trackDegree }, { value: "LANG", label: t.trackLang }]} defaultValue="DEGREE" />
      </Field>
      <Field label={t.ieqasList}>
        <textarea name="list" required rows={6} className={textareaCls} />
      </Field>
      {state?.error && <Alert tone="error">{t.ieqasErrors[state.error]}</Alert>}
      {state?.matched !== undefined && <Alert tone="success">{t.ieqasDone.replace("{n}", String(state.matched))}</Alert>}
      {state?.unmatched && state.unmatched.length > 0 && (
        <Alert tone="info">
          {t.ieqasUnmatched} ({state.unmatched.length}): {state.unmatched.join(", ")}
        </Alert>
      )}
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md}`}>
        {pending ? dict.common.loading : t.ieqasApply}
      </button>
    </form>
  );
}
