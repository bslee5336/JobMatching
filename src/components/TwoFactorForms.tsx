"use client";

import { useActionState } from "react";
import { beginTwoFactor, cancelTwoFactorSetup, confirmTwoFactor, manageTwoFactor, verifyLogin, type TwoFactorState } from "@/app/actions/twoFactor";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Alert, Field } from "./form";
import { btn, inputCls } from "./ui";

const err = (s: TwoFactorState, dict: Dictionary) => s?.error && <Alert tone="error">{dict.twoFactor.errors[s.error]}</Alert>;

function CodeInput({ dict, recovery }: { dict: Dictionary; recovery: boolean }) {
  const t = dict.twoFactor;
  return (
    <Field label={t.code} hint={recovery ? t.codeHint : undefined}>
      <input name="code" required maxLength={20} autoComplete="one-time-code" inputMode={recovery ? undefined : "numeric"} autoCapitalize="none" className={`${inputCls} font-mono text-base tracking-widest`} />
    </Field>
  );
}

function Password({ dict }: { dict: Dictionary }) {
  return (
    <Field label={dict.account.currentPassword}>
      <input name="password" type="password" required autoComplete="current-password" className={inputCls} />
    </Field>
  );
}

function Codes({ codes, dict }: { codes: string[]; dict: Dictionary }) {
  const t = dict.twoFactor;
  return (
    <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
      <p className="font-semibold text-amber-900">{t.codesTitle}</p>
      <p className="text-amber-900">{t.codesHelp}</p>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-1 font-mono">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
    </div>
  );
}

export function VerifyLoginForm({ lang, dict }: { lang: string; dict: Dictionary }) {
  const [state, action, pending] = useActionState(verifyLogin, undefined);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="lang" value={lang} />
      <p className="text-sm text-slate-600">{dict.twoFactor.verifyHelp}</p>
      <CodeInput dict={dict} recovery />
      {err(state, dict)}
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.lg} w-full`}>
        {pending ? dict.common.loading : dict.common.login}
      </button>
    </form>
  );
}

/** 계정 설정의 2단계 로그인: 꺼짐 → 설정 중(QR) → 켜짐. qr은 설정 중일 때만 온다 */
export function TwoFactorPanel({ enabled, setup, left, dict }: { enabled: boolean; setup: { qr: string; secret: string } | null; left: number; dict: Dictionary }) {
  const t = dict.twoFactor;
  const [b, begin, bp] = useActionState(beginTwoFactor, undefined);
  const [c, confirm, cp] = useActionState(confirmTwoFactor, undefined);
  const [m, manage, mp] = useActionState(manageTwoFactor, undefined);
  if (enabled)
    return (
      <div className="space-y-4">
        {(m?.codes ?? c?.codes) && <Codes codes={(m?.codes ?? c?.codes)!} dict={dict} />}
        <p className="text-sm text-slate-600">{t.left.replace("{n}", String(left))}</p>
        <form action={manage} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Password dict={dict} />
            <CodeInput dict={dict} recovery />
          </div>
          {err(m, dict)}
          <div className="flex flex-wrap gap-2">
            <button name="op" value="codes" disabled={mp} className={`${btn.base} ${btn.secondary} ${btn.md}`}>
              {t.renew}
            </button>
            <button name="op" value="off" disabled={mp} className={`${btn.base} ${btn.md} border border-red-200 bg-white text-red-600 hover:bg-red-50`}>
              {t.turnOff}
            </button>
          </div>
        </form>
      </div>
    );
  if (setup)
    return (
      <div className="space-y-4">
        <p className="text-sm text-slate-600">{t.scan}</p>
        <div className="flex flex-wrap items-center gap-5">
          {/* eslint-disable-next-line @next/next/no-img-element -- 서버에서 만든 data URI QR */}
          <img src={setup.qr} alt={t.qrAlt} width={180} height={180} className="rounded-xl border bg-white p-2" />
          <div className="min-w-0 text-sm">
            <p className="text-slate-600">{t.manual}</p>
            <p className="mt-1 font-mono font-semibold break-all select-all">{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</p>
          </div>
        </div>
        <form action={confirm} className="max-w-xs space-y-3">
          <CodeInput dict={dict} recovery={false} />
          {err(c, dict)}
          <button disabled={cp} className={`${btn.base} ${btn.primary} ${btn.md}`}>
            {t.confirm}
          </button>
        </form>
        <form action={cancelTwoFactorSetup}>
          <button className="text-xs text-slate-500 hover:underline">{t.cancel}</button>
        </form>
      </div>
    );
  return (
    <form action={begin} className="max-w-sm space-y-4">
      <Password dict={dict} />
      {err(b, dict)}
      <button disabled={bp} className={`${btn.base} ${btn.primary} ${btn.md}`}>
        {t.turnOn}
      </button>
    </form>
  );
}
