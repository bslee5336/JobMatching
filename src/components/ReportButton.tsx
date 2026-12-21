"use client";

import { useActionState } from "react";
import { submitReport, type ReportState } from "@/app/actions/reports";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { REPORT_REASONS } from "@/lib/domain/moderation";
import { Alert, Select, optionsOf, textareaCls } from "./form";
import { btn } from "./ui";

/** AD-05 신고: 접어 둔 작은 폼 (기회 상세·기관·메시지 스레드) */
export function ReportButton({ targetType, targetId, dict }: { targetType: string; targetId: string; dict: Dictionary }) {
  const t = dict.report;
  const [state, action, pending] = useActionState<ReportState, FormData>(submitReport, undefined);
  if (state?.ok) return <Alert tone="success">{t.thanks}</Alert>;
  return (
    <details className="group text-sm">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs text-slate-500 hover:text-red-700">
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={2}>
          <path d="M4 22V4m0 0h12l-2 4 2 4H4" />
        </svg>
        {t.button}
      </summary>
      <form action={action} className="mt-3 space-y-3 rounded-xl border bg-white p-4">
        <input type="hidden" name="targetType" value={targetType} />
        <input type="hidden" name="targetId" value={targetId} />
        <label className="block space-y-1.5">
          <span className="font-medium text-slate-700">{t.reason}</span>
          <Select name="reason" options={optionsOf(REPORT_REASONS, t.reasons)} required placeholder="—" />
        </label>
        <label className="block space-y-1.5">
          <span className="font-medium text-slate-700">{t.detail}</span>
          <textarea name="detail" maxLength={2000} rows={3} className={textareaCls} placeholder={t.detailHint} />
        </label>
        {state?.error && <Alert tone="error">{t.errors[state.error as keyof typeof t.errors] ?? t.errors.invalid}</Alert>}
        <p className="text-xs text-slate-500">{t.privacy}</p>
        <button disabled={pending} className={`${btn.base} ${btn.danger} h-9 px-4 text-sm`}>
          {pending ? t.sending : t.submit}
        </button>
      </form>
    </details>
  );
}
