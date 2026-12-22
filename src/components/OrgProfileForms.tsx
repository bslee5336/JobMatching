"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { saveOrgProfile, transferOwnership } from "@/app/actions/orgProfile";
import { localeLabels, locales } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Alert, Field, Select, textareaCls } from "./form";
import { btn, inputCls } from "./ui";

type Values = { nameKo: string; nameVi: string; nameEn: string; region: string; website: string; description: string; descLang: string };

export function OrgProfileForm({ values, needsApproval, dict }: { values: Values; needsApproval: boolean; dict: Dictionary }) {
  const [state, action, pending] = useActionState(saveOrgProfile, undefined);
  // 오류가 나도 쓴 글이 사라지지 않도록 직접 관리한다 (폼은 제출 뒤 초기화된다)
  const [v, setV] = useState(values);
  const t = dict.orgProfile;
  const bind = (k: keyof Values) => ({ name: k, value: v[k], onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }) });
  return (
    <form action={action} className="space-y-4">
      <Field label={dict.auth.orgNameKo} hint={t.nameLocked}>
        <input value={v.nameKo} disabled className={`${inputCls} bg-slate-50 text-slate-500`} />
      </Field>
      {needsApproval && <p className="text-xs text-slate-500">{t.nameApproval}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.nameVi}>
          <input {...bind("nameVi")} maxLength={200} className={inputCls} />
        </Field>
        <Field label={t.nameEn}>
          <input {...bind("nameEn")} maxLength={200} className={inputCls} />
        </Field>
        <Field label={dict.auth.region}>
          <input {...bind("region")} required maxLength={100} className={inputCls} />
        </Field>
        <Field label={t.website}>
          <input {...bind("website")} maxLength={300} placeholder="https://" className={inputCls} />
        </Field>
      </div>
      <Field label={t.description} hint={t.descriptionHint}>
        <textarea {...bind("description")} maxLength={3000} rows={8} className={textareaCls} />
      </Field>
      <Field label={t.descLang} className="max-w-xs">
        <Select name="descLang" defaultValue={values.descLang} required options={locales.map((l) => ({ value: l, label: localeLabels[l] }))} />
      </Field>
      {state?.error && <Alert tone="error">{t.errors[state.error]}</Alert>}
      {state?.ok && <Alert tone="success">{state.queued ? t.savedQueued : t.saved}</Alert>}
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md}`}>
        {pending ? dict.common.loading : t.save}
      </button>
    </form>
  );
}

export function LogoUpload({ dict }: { dict: Dictionary }) {
  const router = useRouter();
  const t = dict.orgProfile;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function upload(file: File) {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/org-logo", { method: "POST", headers: { "content-type": "application/octet-stream" }, body: file });
      const key = res.ok ? null : (((await res.json().catch(() => ({}))) as { error?: string }).error ?? "format");
      if (key) setError(t.logoErrors[key as keyof typeof t.logoErrors] ?? t.logoErrors.format);
      else router.refresh();
    } catch {
      setError(t.logoErrors.format);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      <label className={`${btn.base} ${btn.secondary} ${btn.md} cursor-pointer focus-within:ring-4 focus-within:ring-brand-100 ${busy ? "pointer-events-none opacity-60" : ""}`}>
        {busy ? dict.docs.uploading : t.logoUpload}
        <input
          type="file"
          accept="image/png,image/jpeg"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void upload(f);
          }}
        />
      </label>
      <p className="text-xs text-slate-500">{t.logoHint}</p>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}

export function TransferForm({ members, dict }: { members: { id: string; name: string }[]; dict: Dictionary }) {
  const [state, action, pending] = useActionState(transferOwnership, undefined);
  const t = dict.orgProfile;
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t.newOwner}>
          <Select name="memberId" required placeholder="—" options={members.map((m) => ({ value: m.id, label: m.name }))} />
        </Field>
        <Field label={dict.account.currentPassword}>
          <input name="password" type="password" required autoComplete="current-password" className={inputCls} />
        </Field>
      </div>
      {state?.error && <Alert tone="error">{t.transferErrors[state.error]}</Alert>}
      <button disabled={pending} className={`${btn.base} ${btn.secondary} ${btn.md}`}>
        {pending ? dict.common.loading : t.transfer}
      </button>
    </form>
  );
}
