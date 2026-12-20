"use client";

import { useActionState } from "react";
import { confirmProxyApplication, createOffer, createProxyApplication } from "@/app/actions/linkage";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Alert, textareaCls } from "./form";
import { btn, inputCls } from "./ui";

const small = "h-8 px-3 text-xs";

/** 학생: 유학원이 준비한 대학 지원서를 확인해 제출하거나 거절 */
export function ProxyConfirmForm({ id, dict }: { id: string; dict: Dictionary }) {
  const [state, action, pending] = useActionState(confirmProxyApplication, undefined);
  const t = dict.linkage;
  return (
    <form action={action} className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <input type="hidden" name="id" value={id} />
      <p className="text-sm text-amber-900">{t.proxyPendingHelp}</p>
      {state?.error && <Alert tone="error">{t.errors[state.error as keyof typeof t.errors] ?? t.errors.invalid}</Alert>}
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input type="checkbox" name="consentShare" className="mt-0.5 size-4 accent-brand-600" />
        <span>{t.consentShare}</span>
      </label>
      <div className="flex flex-wrap gap-2">
        <button name="decision" value="confirm" disabled={pending} className={`${btn.base} ${btn.primary} ${small}`}>
          {t.confirmSubmit}
        </button>
        <button name="decision" value="decline" disabled={pending} className={`${btn.base} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 ${small}`}>
          {t.decline}
        </button>
      </div>
    </form>
  );
}

/** 유학원: 위임받은 학생의 대학 과정 지원서 초안 */
export function ProxyApplyForm({ engagementId, programs, dict }: { engagementId: string; programs: { id: string; label: string }[]; dict: Dictionary }) {
  const [state, action, pending] = useActionState(createProxyApplication, undefined);
  const t = dict.linkage;
  if (programs.length === 0) return <p className="text-xs text-slate-500">{t.noEligiblePrograms}</p>;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="engagementId" value={engagementId} />
      {state?.error && <Alert tone="error">{t.errors[state.error as keyof typeof t.errors] ?? t.errors.invalid}</Alert>}
      {state?.done && <Alert tone="success">{t.proxyCreated}</Alert>}
      <select name="programId" required aria-label={t.program} className={inputCls}>
        {programs.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
      <textarea name="message" rows={2} maxLength={2000} placeholder={t.messagePlaceholder} aria-label={t.messagePlaceholder} className={`${textareaCls} min-h-16`} />
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${small}`}>
        {t.createProxy}
      </button>
    </form>
  );
}

/** 대학: 조건부 입학 제안 */
export function OfferForm({ applicationId, dict }: { applicationId: string; dict: Dictionary }) {
  const [state, action, pending] = useActionState(createOffer, undefined);
  const t = dict.linkage;
  return (
    <details className="rounded-xl border border-slate-200 p-3 text-sm">
      <summary className="cursor-pointer font-medium text-brand-700">{t.makeOffer}</summary>
      <form action={action} className="mt-3 space-y-3">
        <input type="hidden" name="applicationId" value={applicationId} />
        {state?.error && <Alert tone="error">{t.errors[state.error as keyof typeof t.errors] ?? t.errors.invalid}</Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="text-xs text-slate-500">{t.minTopik}</span>
            <select name="minTopik" defaultValue="0" className={inputCls}>
              {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? "—" : `TOPIK ${n}`}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-xs text-slate-500">{t.minIelts}</span>
            <input name="minIelts" type="number" step="0.5" min="0" max="9" className={inputCls} />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-slate-500">{t.scholarship}</span>
            <input name="scholarshipPct" type="number" min="0" max="100" defaultValue="0" className={inputCls} />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-slate-500">{t.deadline}</span>
            <input name="deadline" type="date" className={inputCls} />
          </label>
        </div>
        <textarea name="note" rows={2} maxLength={1000} placeholder={t.notePlaceholder} aria-label={t.notePlaceholder} className={`${textareaCls} min-h-16`} />
        <p className="text-xs text-slate-500">{t.offerHelp}</p>
        <button disabled={pending} className={`${btn.base} ${btn.primary} ${small}`}>
          {t.sendOffer}
        </button>
      </form>
    </details>
  );
}
