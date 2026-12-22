"use client";

import { useActionState } from "react";
import { saveSearch } from "@/app/actions/saved";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { SearchFilters } from "@/lib/domain/savedSearch";
import { Alert } from "./form";
import { Icon, btn, inputCls } from "./ui";

/** 검색 화면: 지금 조건을 저장하고 새 글 알림 받기 */
export function SaveSearchForm({ filters, dict }: { filters: SearchFilters; dict: Dictionary }) {
  const [state, action, pending] = useActionState(saveSearch, undefined);
  const t = dict.saved;
  if (state?.ok) return <Alert tone="success">{t.savedOk}</Alert>;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 rounded-2xl border border-dashed border-brand-200 bg-brand-50/50 p-3">
      {Object.entries(filters).map(([k, v]) => (
        <input key={k} type="hidden" name={k === "grad" ? "visa" : k} value={k === "grad" ? "grad" : String(v)} />
      ))}
      <Icon name="bell" className="size-4 text-brand-600" />
      <span className="text-sm text-slate-700">{t.saveHint}</span>
      <input name="label" maxLength={120} placeholder={t.labelPh} className={`${inputCls} h-9 max-w-56`} />
      <button disabled={pending} className={`${btn.base} ${btn.primary} h-9 px-4 text-sm`}>
        {pending ? dict.common.loading : t.save}
      </button>
      {state?.error && (
        <div className="w-full">
          <Alert tone="error">{t.errors[state.error]}</Alert>
        </div>
      )}
    </form>
  );
}
