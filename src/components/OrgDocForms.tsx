"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { resubmitOrg } from "@/app/actions/orgDocs";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { DOC_MAX_BYTES } from "@/lib/domain/documents";
import { ORG_DOC_KINDS, type OrgDocKind } from "@/lib/domain/orgDocs";
import { Alert, Field } from "./form";
import { Icon, btn, inputCls } from "./ui";

export function OrgDocUpload({ dict, first }: { dict: Dictionary; first: OrgDocKind }) {
  const router = useRouter();
  const t = dict.orgDocs;
  const e = dict.docs.errors;
  const [kind, setKind] = useState<OrgDocKind>(first);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function upload(file: File) {
    setError(null);
    setDone(false);
    if (file.size > DOC_MAX_BYTES) return setError(e.tooLarge);
    setBusy(true);
    try {
      const res = await fetch("/api/org-documents", {
        method: "POST",
        headers: { "x-kind": kind, "x-name": encodeURIComponent(file.name), "content-type": "application/octet-stream" },
        body: file,
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "invalid");
      setDone(true);
      router.refresh();
    } catch (x) {
      const key = x instanceof Error ? x.message : "invalid";
      setError(key === "count" ? t.tooMany : (e[key as keyof typeof e] ?? e.invalid));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <Field label={dict.docs.kind} className="max-w-sm">
        <select value={kind} onChange={(ev) => setKind(ev.target.value as OrgDocKind)} className={inputCls}>
          {ORG_DOC_KINDS.map((k) => (
            <option key={k} value={k}>
              {t.kinds[k]}
            </option>
          ))}
        </select>
      </Field>
      <label className={`${btn.base} ${btn.secondary} ${btn.md} cursor-pointer focus-within:ring-4 focus-within:ring-brand-100 ${busy ? "pointer-events-none opacity-60" : ""}`}>
        <Icon name="send" className="size-4" />
        {busy ? dict.docs.uploading : dict.docs.upload}
        <input
          type="file"
          accept="application/pdf,image/png,image/jpeg"
          className="sr-only"
          disabled={busy}
          onChange={(ev) => {
            const f = ev.target.files?.[0];
            ev.target.value = "";
            if (f) void upload(f);
          }}
        />
      </label>
      <p className="text-xs text-slate-500">{dict.docs.formats}</p>
      {done && <Alert tone="success">{dict.docs.uploaded}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}

export function ResubmitForm({ dict, bizRegNo, licenseNo, needsLicense }: { dict: Dictionary; bizRegNo: string; licenseNo: string; needsLicense: boolean }) {
  const [state, action, pending] = useActionState(resubmitOrg, undefined);
  const t = dict.orgDocs;
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={dict.auth.bizRegNo}>
          <input name="bizRegNo" required minLength={3} maxLength={50} defaultValue={bizRegNo} className={inputCls} />
        </Field>
        {needsLicense && (
          <Field label={dict.auth.agencyLicenseNo}>
            <input name="agencyLicenseNo" required maxLength={50} defaultValue={licenseNo} className={inputCls} />
          </Field>
        )}
      </div>
      {state?.error && <Alert tone="error">{t.errors[state.error]}</Alert>}
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md}`}>
        {pending ? dict.common.loading : t.resubmit}
      </button>
    </form>
  );
}
