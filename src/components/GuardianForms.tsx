"use client";

import { useActionState } from "react";
import { guardianRespond, requestGuardianConsent } from "@/app/actions/guardian";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { GUARDIAN_RELATIONS } from "@/lib/domain/trust";
import { Alert, Field, Select, optionsOf } from "./form";
import { btn, inputCls } from "./ui";

/** 학생: 보호자 이메일로 동의 요청 */
export function GuardianRequestForm({ dict }: { dict: Dictionary }) {
  const [state, action, pending] = useActionState(requestGuardianConsent, undefined);
  const t = dict.guardian;
  if (state?.ok) return <Alert tone="success">{state.mailed ? t.sent : t.queued}</Alert>;
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t.name}>
          <input name="guardianName" required maxLength={100} className={inputCls} />
        </Field>
        <Field label={t.relation}>
          <Select name="relation" options={optionsOf(GUARDIAN_RELATIONS, t.relations)} defaultValue="PARENT" />
        </Field>
        <Field label={t.email}>
          <input name="guardianEmail" type="email" required maxLength={200} className={inputCls} />
        </Field>
      </div>
      {state?.error && <Alert tone="error">{t.errors[state.error]}</Alert>}
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md}`}>
        {pending ? dict.common.loading : t.request}
      </button>
    </form>
  );
}

/** 보호자: 메일 링크에서 승인·거절 */
export function GuardianDecisionForm({ token, dict }: { token: string; dict: Dictionary }) {
  const [state, action, pending] = useActionState(guardianRespond, undefined);
  const t = dict.guardian;
  if (state?.done) return <Alert tone="success">{state.done === "APPROVED" ? t.approvedThanks : t.declinedThanks}</Alert>;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="t" value={token} />
      <label className="flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-700">
        <input type="checkbox" name="confirm" className="mt-1 size-4 shrink-0 accent-brand-600" />
        {t.confirmText}
      </label>
      {state?.error && <Alert tone="error">{t.decisionErrors[state.error]}</Alert>}
      <div className="flex flex-wrap gap-2">
        <button name="decision" value="APPROVED" disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md}`}>
          {t.approve}
        </button>
        <button name="decision" value="DECLINED" disabled={pending} className={`${btn.base} ${btn.secondary} ${btn.md}`}>
          {t.decline}
        </button>
      </div>
    </form>
  );
}
