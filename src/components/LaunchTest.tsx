"use client";

import { useActionState } from "react";
import { testConnection } from "@/app/actions/launch";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Alert } from "./form";
import { btn } from "./ui";

export function LaunchTest({ what, dict }: { what: "mail" | "ai"; dict: Dictionary }) {
  const [state, action, pending] = useActionState(testConnection, undefined);
  const t = dict.launch;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="what" value={what} />
      <button disabled={pending} className={`${btn.base} ${btn.secondary} h-9 px-3 text-xs`}>
        {pending ? dict.common.loading : t.testButtons[what]}
      </button>
      {state?.ok && <Alert tone="success">{t.testOk[state.ok]}</Alert>}
      {state?.error && (
        <Alert tone="error">
          {t.testErrors[state.error]}
          {state.detail && <span className="mt-1 block font-mono text-xs break-all">{state.detail}</span>}
        </Alert>
      )}
    </form>
  );
}
