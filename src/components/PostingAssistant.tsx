"use client";

import { useActionState } from "react";
import { draftPostingAction } from "@/app/actions/opportunities";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { OppTypeCode } from "@/lib/domain/catalog";
import { OpportunityForm, type OppValues } from "./OpportunityForm";
import { Alert, textareaCls } from "./form";
import { Card, Icon, btn } from "./ui";

/** AI-07: 메모를 붙여 넣으면 폼을 채워 준다. 저장은 사용자가 확인 후 직접. */
export function PostingAssistant({ kind, lang, dict, values, aiEnabled }: { kind: OppTypeCode; lang: Locale; dict: Dictionary; values: OppValues; aiEnabled: boolean }) {
  const [state, action, pending] = useActionState(draftPostingAction, undefined);
  const t = dict.postingAi;
  const merged = state?.values ? { ...values, ...state.values } : values;
  return (
    <div className="space-y-5">
      {aiEnabled && (
        <Card className="space-y-3 border-brand-100 bg-gradient-to-br from-brand-50/70 to-white p-5">
          <div className="flex items-center gap-2">
            <Icon name="sparkles" className="size-5 text-brand-600" />
            <h2 className="font-semibold text-slate-900">{t.title}</h2>
          </div>
          <p className="text-sm text-slate-600">{t.help}</p>
          <form action={action} className="space-y-2">
            <textarea name="notes" rows={5} maxLength={6000} placeholder={t.placeholder[kind]} aria-label={t.title} className={textareaCls} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500">{t.notice}</p>
              <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md}`}>
                <Icon name="sparkles" className="size-4" />
                {pending ? t.working : t.fill}
              </button>
            </div>
          </form>
          {state?.error && <Alert tone="error">{t.errors[state.error as keyof typeof t.errors] ?? t.errors.error}</Alert>}
          {state?.values && <Alert tone="success">{t.filled}</Alert>}
          {state?.warnings && state.warnings.length > 0 && (
            <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-semibold">{t.warnings}</p>
              <ul className="list-disc space-y-0.5 pl-5">
                {state.warnings.map((w, i) => (
                  <li key={i}>{w[lang]}</li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      )}
      {/* 초안이 오면 폼을 새 초기값으로 다시 그린다 */}
      <OpportunityForm key={state?.v ?? 0} kind={kind} lang={lang} dict={dict} values={merged} />
    </div>
  );
}
