"use client";

import { useActionState } from "react";
import { refreshMyMatches, refreshOrgMatches, type MatchState } from "@/app/actions/matching";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Alert } from "./form";
import { Icon, btn } from "./ui";

function Inner({ state, pending, dict }: { state: MatchState; pending: boolean; dict: Dictionary }) {
  const t = dict.match;
  return (
    <div className="flex flex-col items-end gap-2">
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md}`}>
        <Icon name="refresh" className={`size-4 ${pending ? "animate-spin" : ""}`} />
        {pending ? t.refreshing : t.refresh}
      </button>
      {state?.error && <Alert tone="error">{dict.ai.errors[state.error as keyof typeof dict.ai.errors] ?? dict.ai.errors.aiError}</Alert>}
    </div>
  );
}

export function RefreshMyMatches({ dict }: { dict: Dictionary }) {
  const [state, action, pending] = useActionState(refreshMyMatches, undefined);
  return (
    <form action={action}>
      <Inner state={state} pending={pending} dict={dict} />
    </form>
  );
}

export function RefreshOrgMatches({ type, id, dict }: { type: string; id: string; dict: Dictionary }) {
  const [state, action, pending] = useActionState(refreshOrgMatches, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="id" value={id} />
      <Inner state={state} pending={pending} dict={dict} />
    </form>
  );
}
