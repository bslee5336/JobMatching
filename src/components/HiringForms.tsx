"use client";

import { useActionState } from "react";
import { inviteCandidate } from "@/app/actions/hiring";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Alert, Field, textareaCls } from "./form";
import { Icon, btn, inputCls } from "./ui";

/** 익명 후보자에게 지원 제안 보내기. 공고가 하나로 정해진 화면에서는 고르는 칸을 숨긴다 */
export function InviteCandidateForm({ candidateId, opps, dict }: { candidateId: string; opps: { id: string; title: string }[]; dict: Dictionary }) {
  const [state, action, pending] = useActionState(inviteCandidate, undefined);
  const t = dict.hiring;
  if (state?.ok) return <Alert tone="success">{t.inviteSent}</Alert>;
  return (
    <details className="text-sm" open={!!state?.error || undefined}>
      <summary className={`${btn.base} ${btn.secondary} h-9 cursor-pointer list-none px-3 text-xs`}>
        <Icon name="send" className="size-3.5" />
        {t.invite}
      </summary>
      <form action={action} className="mt-3 space-y-3 rounded-xl border bg-slate-50/70 p-4">
        <input type="hidden" name="candidateId" value={candidateId} />
        {opps.length === 1 ? (
          <input type="hidden" name="oppId" value={opps[0].id} />
        ) : (
          <Field label={t.pickOpp}>
            <select name="oppId" required className={inputCls}>
              {opps.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={t.inviteMessage} hint={t.inviteHint}>
          <textarea name="message" maxLength={1000} className={textareaCls} />
        </Field>
        {state?.error && <Alert tone="error">{t.errors[state.error]}</Alert>}
        <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md}`}>
          {pending ? dict.common.loading : t.sendInvite}
        </button>
      </form>
    </details>
  );
}
