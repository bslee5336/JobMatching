"use client";

import { useActionState } from "react";
import { saveArticle, type KbState } from "@/app/actions/knowledge";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Alert, Field, Select, textareaCls } from "./form";
import { btn, inputCls } from "./ui";

type Article = { id: string; slug: string; locale: string; title: string; body: string; sourceUrl: string; tags: string[]; active: boolean } | null;

export function KbForm({ article, lang, dict }: { article: Article; lang: string; dict: Dictionary }) {
  const t = dict.kbAdmin;
  const [state, action, pending] = useActionState<KbState, FormData>(saveArticle, undefined);
  const err = state?.error;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="lang" value={lang} />
      {article && <input type="hidden" name="id" value={article.id} />}
      <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
        <Field label={t.slug} hint={t.slugHint}>
          <input name="slug" required defaultValue={article?.slug} readOnly={!!article} pattern="[a-z0-9][a-z0-9-]{1,60}" className={`${inputCls} font-mono ${article ? "bg-slate-50" : ""}`} />
        </Field>
        <Field label={t.locale}>
          {article ? (
            <>
              <input type="hidden" name="locale" value={article.locale} />
              <input readOnly value={article.locale.toUpperCase()} className={`${inputCls} bg-slate-50`} />
            </>
          ) : (
            <Select name="locale" options={["ko", "vi", "en"].map((l) => ({ value: l, label: l.toUpperCase() }))} defaultValue={lang} />
          )}
        </Field>
      </div>
      <Field label={t.titleField}>
        <input name="title" required minLength={2} maxLength={200} defaultValue={article?.title} className={inputCls} />
      </Field>
      <Field label={t.body} hint={t.bodyHint}>
        <textarea name="body" required minLength={10} maxLength={8000} rows={12} defaultValue={article?.body} className={textareaCls} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.sourceUrl} hint={t.sourceHint}>
          <input name="sourceUrl" required maxLength={500} defaultValue={article?.sourceUrl} className={inputCls} />
        </Field>
        <Field label={t.tags} hint={t.tagsHint}>
          <input name="tags" maxLength={400} defaultValue={article?.tags.join(", ")} className={inputCls} />
        </Field>
      </div>
      <label className="flex items-center gap-3 text-sm">
        <input type="checkbox" name="active" defaultChecked={article?.active ?? true} className="size-4 accent-brand-600" />
        <span className="font-medium text-slate-700">{t.active}</span>
      </label>
      {err && <Alert tone="error">{err === "duplicate" ? t.errDuplicate : err.startsWith("field:") ? `${t.errField}: ${err.slice(6)}` : t.errInvalid}</Alert>}
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md}`}>
        {pending ? t.saving : t.save}
      </button>
    </form>
  );
}
