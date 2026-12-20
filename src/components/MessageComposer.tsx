"use client";

import { useActionState } from "react";
import { sendMessage } from "@/app/actions/messages";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Alert, textareaCls } from "./form";
import { Icon, btn } from "./ui";

export function MessageComposer({ kind, id, dict }: { kind: string; id: string; dict: Dictionary }) {
  const [state, action, pending] = useActionState(sendMessage, undefined);
  const t = dict.messages;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      {state?.error && <Alert tone="error">{t.errors[state.error as keyof typeof t.errors] ?? t.errors.invalid}</Alert>}
      {/* 보낸 뒤 입력란을 비우기 위해 key를 바꾼다 */}
      <textarea key={state?.done ?? 0} name="body" required maxLength={4000} rows={3} placeholder={t.placeholder} aria-label={t.placeholder} className={textareaCls} />
      <div className="flex justify-end">
        <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md}`}>
          <Icon name="send" className="size-4" />
          {t.send}
        </button>
      </div>
    </form>
  );
}
