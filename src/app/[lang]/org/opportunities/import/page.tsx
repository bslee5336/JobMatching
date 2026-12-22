import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireOrg } from "@/lib/auth/org";
import { COLUMNS, IMPORT_MAX_ROWS, columnLabel, valueLabel } from "@/lib/domain/oppImport";
import { oppKindOf } from "@/lib/org-opportunities";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { ImportForm } from "@/components/ImportForms";
import { FormSection } from "@/components/form";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { btn } from "@/components/ui";

export default async function ImportPage({ params }: PageProps<"/[lang]/org/opportunities/import">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.oppImport.title} subtitle={dict.oppImport.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Import lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Import({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { org } = await requireOrg(lang);
  const kind = oppKindOf(org.type);
  if (!kind) return <EmptyState>{dict.orgOpp.unsupported}</EmptyState>;
  const t = dict.oppImport;
  const cols = COLUMNS[kind];
  return (
    <div className="space-y-5">
      <FormSection title={t.step1}>
        <p className="mb-4 text-sm text-slate-600">{fill(t.step1Help, { n: IMPORT_MAX_ROWS })}</p>
        <a href={`/api/org/import-template?lang=${lang}`} download className={`${btn.base} ${btn.secondary} ${btn.md}`}>
          {t.template}
        </a>
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-medium text-brand-700">{t.columns}</summary>
          <dl className="mt-3 divide-y rounded-xl border">
            {cols.map((c) => (
              <div key={c.key} className="grid gap-1 px-4 py-2.5 sm:grid-cols-[12rem_1fr]">
                <dt className="font-medium">
                  {columnLabel(c.key, dict)}
                  {c.must && <span className="text-red-600"> *</span>}
                </dt>
                <dd className="text-slate-600">{c.values ? c.values.map((v) => valueLabel(c.key, v, dict)).join(", ") : c.type === "bool" ? t.yesHint : c.type === "date" ? "YYYY-MM-DD" : c.type === "month" ? "YYYY-MM" : ""}</dd>
              </div>
            ))}
          </dl>
        </details>
      </FormSection>
      <FormSection title={t.step2}>
        <p className="mb-4 text-sm text-slate-600">{t.step2Help}</p>
        <ImportForm lang={lang} dict={dict} labels={Object.fromEntries(cols.map((c) => [c.key, columnLabel(c.key, dict)]))} />
      </FormSection>
    </div>
  );
}
