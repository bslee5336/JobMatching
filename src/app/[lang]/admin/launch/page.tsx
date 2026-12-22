import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth/guards";
import { setManualItem } from "@/app/actions/launch";
import { launchItems, type LaunchItem } from "@/lib/launch";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { LaunchTest } from "@/components/LaunchTest";
import { Alert } from "@/components/form";
import { PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { Card, Icon, btn } from "@/components/ui";

export default async function LaunchPage({ params }: PageProps<"/[lang]/admin/launch">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.launch.title} subtitle={dict.launch.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Launch lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Launch({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  await requireAdmin(lang);
  const t = dict.launch;
  const items = await launchItems();
  const left = items.filter((i) => i.level === "must" && !i.ok).length;
  return (
    <div className="space-y-8">
      <Alert tone={left === 0 ? "success" : "info"}>{left === 0 ? t.ready : fill(t.left, { n: left })}</Alert>
      {(["must", "should", "later"] as const).map((level) => (
        <section key={level} className="space-y-3">
          <h2 className="font-semibold">{t.levels[level]}</h2>
          {items
            .filter((i) => i.level === level)
            .map((i) => (
              <Item key={i.key} item={i} lang={lang} dict={dict} />
            ))}
        </section>
      ))}
    </div>
  );
}

function Item({ item, lang, dict }: { item: LaunchItem; lang: Locale; dict: Dictionary }) {
  const t = dict.launch;
  const x = t.items[item.key];
  return (
    <Card className="p-5">
      <div className="flex items-start gap-4">
        <span className={`grid size-8 shrink-0 place-items-center rounded-full ${item.ok ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
          <Icon name={item.ok ? "check" : "clock"} className="size-4" />
        </span>
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-medium">{x.title}</h3>
            <Pill tone={item.ok ? "emerald" : "amber"}>{item.ok ? t.done : t.todo}</Pill>
          </div>
          <p className="text-sm text-slate-600">{x.why}</p>
          {!item.ok && (
            <ol className="list-decimal space-y-1 rounded-xl bg-slate-50 py-3 pr-4 pl-8 text-sm text-slate-700">
              {x.how.map((h) => (
                <li key={h} className="break-words">
                  {h}
                </li>
              ))}
            </ol>
          )}
          <div className="flex flex-wrap items-start gap-3">
            {item.test && <LaunchTest what={item.test} dict={dict} />}
            {item.manual && (
              <form action={setManualItem}>
                <input type="hidden" name="key" value={item.key} />
                <input type="hidden" name="done" value={item.ok ? "0" : "1"} />
                <button className={`${btn.base} ${btn.secondary} h-9 px-3 text-xs`}>{item.ok ? t.unmark : t.mark}</button>
              </form>
            )}
            {item.path && (
              <Link href={`/${lang}${item.path}`} className="py-2 text-sm font-medium text-brand-700 hover:underline">
                {t.open} →
              </Link>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
