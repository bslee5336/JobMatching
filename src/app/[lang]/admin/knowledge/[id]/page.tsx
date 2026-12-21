import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { restoreRevision } from "@/app/actions/knowledge";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { dateTime } from "@/lib/format";
import { PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Alert } from "@/components/form";
import { KbForm } from "@/components/KbForm";
import { Card } from "@/components/ui";

// AD-04 안내 문서 편집 + 변경 이력 (되돌리기)
export default function AdminKnowledgeEditPage({ params, searchParams }: PageProps<"/[lang]/admin/knowledge/[id]">) {
  // [id]는 요청 시점에만 알 수 있으므로 params는 Suspense 안에서 읽는다
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Suspense fallback={<PageSkeleton />}>
        <Edit params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Edit({ params, searchParams }: { params: Promise<{ lang: string; id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { lang, id } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  await requireAdmin(lang);
  const sp = await searchParams;
  const t = dict.kbAdmin;
  const article = id === "new" ? null : await db.knowledgeArticle.findUnique({ where: { id } });
  if (id !== "new" && !article) notFound();
  const revisions = article ? await db.knowledgeRevision.findMany({ where: { articleId: article.id }, orderBy: { version: "desc" }, take: 30 }) : [];
  return (
    <div>
      <Link href={`/${lang}/admin/knowledge`} className="text-sm text-slate-500 hover:text-slate-800">
        ← {t.title}
      </Link>
      <div className="mt-4" />
      <PageHeader title={article ? article.title : t.new} subtitle={article ? `${article.slug} · ${article.locale.toUpperCase()} · v${article.version}` : t.subtitle} />
      {sp.saved && (
        <div className="mb-4">
          <Alert tone="success">{t.saved}</Alert>
        </div>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_280px]">
        <Card className="p-5">
          <KbForm article={article} lang={lang} dict={dict} />
        </Card>
        {article && (
          <Card className="p-5">
            <h2 className="mb-3 font-semibold">{t.history}</h2>
            {revisions.length === 0 && <p className="text-sm text-slate-500">{t.noHistory}</p>}
            <ul className="space-y-3 text-sm">
              {revisions.map((r) => (
                <li key={r.id} className="border-b border-slate-100 pb-3 last:border-0">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">v{r.version}</span>
                    <form action={restoreRevision}>
                      <input type="hidden" name="revisionId" value={r.id} />
                      <button className="text-xs font-medium text-brand-700 hover:underline">{t.restore}</button>
                    </form>
                  </div>
                  <p className="truncate text-xs text-slate-600">{r.title}</p>
                  <p className="text-xs text-slate-400">{dateTime(r.createdAt, lang)}</p>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
