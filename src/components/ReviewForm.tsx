"use client";

import { useActionState } from "react";
import { reviewOrganization } from "@/app/actions/admin";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";

export function ReviewForm({ orgId, seen, lang, t }: { orgId: string; seen: string; lang: Locale; t: Dictionary["admin"] }) {
  const [state, action, pending] = useActionState(reviewOrganization, undefined);
  return (
    <form action={action} className="flex min-w-56 flex-col gap-2">
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="seen" value={seen} />
      <input type="hidden" name="lang" value={lang} />
      <input name="note" placeholder={t.notePlaceholder} className="h-9 rounded-lg border bg-white px-3 text-xs focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100" />
      <div className="flex gap-2">
        <button name="decision" value="VERIFIED" disabled={pending} className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
          {t.approve}
        </button>
        <button name="decision" value="REJECTED" disabled={pending} className="flex-1 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60">
          {t.reject}
        </button>
      </div>
      {(state?.error === "noteRequired" || state?.error === "docsMissing" || state?.error === "changed") && (
        <p role="alert" className="text-xs text-red-600">
          {t[state.error]}
        </p>
      )}
    </form>
  );
}
