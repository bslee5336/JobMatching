import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date } from "@/lib/format";
import { PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { Card, btn } from "@/components/ui";

// AD-04 상담 챗봇 안내 문서 목록 (주제별 ko·vi·en)
export default async function AdminKnowledgePage({ params }: PageProps<"/[lang]/admin/knowledge">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader
        title={dict.kbAdmin.title}
        subtitle={dict.kbAdmin.subtitle}
        actions={
          <Link href={`/${lang}/admin/knowledge/new`} className={`${btn.base} ${btn.primary} ${btn.md}`}>
            + {dict.kbAdmin.new}
          </Link>
        }
      />
      <Suspense fallback={<PageSkeleton />}>
        <List lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function List({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  await requireAdmin(lang);
  const t = dict.kbAdmin;
  const rows = await db.knowledgeArticle.findMany({ orderBy: [{ slug: "asc" }, { locale: "asc" }], select: { id: true, slug: true, locale: true, title: true, active: true, editedAt: true, version: true, updatedAt: true } });
  const bySlug = new Map<string, typeof rows>();
  for (const r of rows) bySlug.set(r.slug, [...(bySlug.get(r.slug) ?? []), r]);
  return (
    <Card className="divide-y">
      {[...bySlug.entries()].map(([slug, list]) => (
        <div key={slug} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{(list.find((x) => x.locale === lang) ?? list[0]).title}</p>
            <p className="font-mono text-xs text-slate-400">{slug}</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {list.map((a) => (
              <Link key={a.id} href={`/${lang}/admin/knowledge/${a.id}`} className="rounded-lg border px-2 py-1 text-xs hover:bg-slate-50" title={date(a.updatedAt, lang)}>
                <span className="font-semibold uppercase">{a.locale}</span> v{a.version}
                {a.editedAt && <span className="ml-1 text-violet-700">✎</span>}
                {!a.active && <span className="ml-1 text-red-600">{t.off}</span>}
              </Link>
            ))}
          </div>
          {list.some((a) => !a.active) && <Pill tone="red">{t.inactive}</Pill>}
        </div>
      ))}
    </Card>
  );
}
