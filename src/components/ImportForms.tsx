"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { importOpportunities } from "@/app/actions/oppImport";
import { publishDrafts } from "@/app/actions/opportunities";
import { fill } from "@/lib/format";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Alert } from "./form";
import { btn } from "./ui";

export function ImportForm({ lang, labels, dict }: { lang: string; labels: Record<string, string>; dict: Dictionary }) {
  const [state, action, pending] = useActionState(importOpportunities, undefined);
  const [file, setFile] = useState<File | null>(null);
  const t = dict.oppImport;
  const send = (op: "check" | "save", f: File) => {
    const fd = new FormData();
    fd.set("op", op);
    fd.set("file", f);
    startTransition(() => action(fd));
  };
  const bad = state?.rows?.filter((r) => r.error) ?? [];
  const names = (keys: string[] | undefined) => (keys ?? []).map((k) => labels[k] ?? k).join(", ");
  if (state?.created !== undefined)
    return (
      <div className="space-y-4">
        <Alert tone="success">{fill(t.created, { n: state.created })}</Alert>
        <Link href={`/${lang}/org/opportunities`} className={`${btn.base} ${btn.primary} ${btn.md}`}>
          {dict.orgOpp.title}
        </Link>
      </div>
    );
  return (
    <div className="space-y-4">
      <label className={`${btn.base} ${btn.primary} ${btn.md} cursor-pointer focus-within:ring-4 focus-within:ring-brand-200 ${pending ? "pointer-events-none opacity-60" : ""}`}>
        {pending ? dict.common.loading : t.choose}
        <input
          type="file"
          accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          disabled={pending}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setFile(f);
            send("check", f);
          }}
        />
      </label>
      {file && <p className="text-sm break-all text-slate-600">{file.name}</p>}
      {state?.error && (
        <Alert tone="error">
          {t.errors[state.error]} {names(state.missing)}
        </Alert>
      )}
      {state?.rows && (
        <div className="space-y-3">
          <Alert tone={bad.length ? "error" : "success"}>{bad.length ? fill(t.hasErrors, { n: bad.length, total: state.rows.length }) : fill(t.allGood, { n: state.rows.length })}</Alert>
          <ul className="max-h-96 divide-y overflow-y-auto rounded-xl border text-sm">
            {(bad.length ? bad : state.rows).map((r) => (
              <li key={r.line} className="flex flex-wrap gap-x-3 gap-y-0.5 px-4 py-2.5">
                <span className="text-slate-500">{fill(t.line, { n: r.line })}</span>
                <span className="font-medium break-words">{r.title || "—"}</span>
                {r.error && (
                  <span className="w-full text-red-700">
                    {r.error === "invalid" ? t.checkCells : dict.form.errors[r.error]} {names(r.fields)}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {bad.length === 0 && file && (
            <button type="button" disabled={pending} onClick={() => send("save", file)} className={`${btn.base} ${btn.primary} ${btn.md}`}>
              {fill(t.save, { n: state.rows.length })}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function PublishDraftsButton({ n, dict }: { n: number; dict: Dictionary }) {
  const [state, action, pending] = useActionState(publishDrafts, undefined);
  const t = dict.oppImport;
  if (n === 0 && !state) return null;
  return (
    <form action={action} className="mb-5 flex flex-wrap items-center gap-3">
      {n > 0 && (
        <button disabled={pending} className={`${btn.base} ${btn.secondary} ${btn.md}`}>
          {pending ? dict.common.loading : fill(t.publishAll, { n })}
        </button>
      )}
      {state && <Alert tone="success">{fill(t.publishResult, { a: state.published ?? 0, b: state.held ?? 0, c: state.skipped ?? 0 })}</Alert>}
    </form>
  );
}
