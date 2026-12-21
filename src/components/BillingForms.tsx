"use client";

import { useActionState } from "react";
import { reportPayment, requestPlan } from "@/app/actions/billing";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Alert } from "./form";
import { btn, inputCls } from "./ui";

const small = "h-8 px-3 text-xs";

/** 요금제 신청: 기간 선택 → 청구서 발행 */
export function PlanRequestForm({ plan, prices, dict, disabled }: { plan: string; prices: { months: number; label: string }[]; dict: Dictionary; disabled?: boolean }) {
  const [state, action, pending] = useActionState(requestPlan, undefined);
  const t = dict.billing;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="plan" value={plan} />
      {state?.error && <Alert tone="error">{t.errors[state.error as keyof typeof t.errors] ?? t.errors.invalid}</Alert>}
      {state?.done && <Alert tone="success">{t.requested}</Alert>}
      <select name="months" aria-label={t.period} className={inputCls} defaultValue="12">
        {prices.map((p) => (
          <option key={p.months} value={p.months}>
            {p.label}
          </option>
        ))}
      </select>
      <button disabled={pending || disabled} className={`${btn.base} ${btn.primary} ${btn.md} w-full`}>
        {t.request}
      </button>
    </form>
  );
}

/** 입금 알림: 입금자명·메모 */
export function PaymentReportForm({ id, current, dict }: { id: string; current: string | null; dict: Dictionary }) {
  const [state, action, pending] = useActionState(reportPayment, undefined);
  const t = dict.billing;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <input name="payerNote" required maxLength={300} defaultValue={current ?? ""} placeholder={t.payerNotePh} aria-label={t.payerNotePh} className={`${inputCls} h-8 max-w-xs flex-1 text-xs`} />
      <button disabled={pending} className={`${btn.base} ${btn.secondary} ${small}`}>
        {current ? t.updateReport : t.reportPaid}
      </button>
      {state?.error && <span className="text-xs text-red-600">{t.errors[state.error as keyof typeof t.errors] ?? t.errors.invalid}</span>}
      {state?.done && <span className="text-xs text-emerald-700">{t.reported}</span>}
    </form>
  );
}
