"use client";

import Link from "next/link";
import { useActionState } from "react";
import { applyToOpportunity } from "@/app/actions/applications";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { OppTypeCode } from "@/lib/domain/catalog";
import { fill } from "@/lib/format";
import { Alert, Field, textareaCls } from "./form";
import { btn, inputCls } from "./ui";

export function ApplyForm({ type, id, orgName, lang, dict, pathways = [] }: { type: OppTypeCode; id: string; orgName: string; lang: Locale; dict: Dictionary; pathways?: { id: string; label: string }[] }) {
  const [state, action, pending] = useActionState(applyToOpportunity, undefined);
  const t = dict.apply;
  const isConsult = type === "AGENCY_SERVICE";

  if (state?.done) {
    return (
      <div className="space-y-3">
        <Alert tone="success">{t.done}</Alert>
        <Link href={`/${lang}/my/applications`} className={`${btn.base} ${btn.secondary} ${btn.md} w-full`}>
          {t.viewMine}
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="id" value={id} />
      {pathways.length > 0 && (
        <Field label={dict.pathway.applyWith} hint={dict.pathway.applyWithHint}>
          <select name="pathwayId" defaultValue={pathways[0].id} className={inputCls}>
            <option value="">{dict.pathway.noPackage}</option>
            {pathways.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label={t.message}>
        <textarea name="message" maxLength={2000} placeholder={t.messagePh} className={`${textareaCls} min-h-24`} />
      </Field>
      <label className="flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-700">
        <input type="checkbox" name="consentShare" required className="mt-1 size-4 shrink-0 accent-brand-600" />
        <span>
          {fill(t.consentShare, { org: orgName })}
          <span className="mt-1 block text-xs text-slate-500">{t.contactNote}</span>
        </span>
      </label>
      {state?.error && <Alert tone="error">{t.errors[state.error]}</Alert>}
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.lg} w-full`}>
        {pending ? dict.common.loading : isConsult ? t.request : t.submit}
      </button>
    </form>
  );
}
