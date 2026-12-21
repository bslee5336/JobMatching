import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { revertRules } from "@/app/actions/rules";
import { ensurePolicy, policy, policyVersion } from "@/lib/rules";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { dateTime } from "@/lib/format";
import { PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { RulesForm } from "@/components/RulesForm";
import { Card } from "@/components/ui";

// AD-03 적격성 규칙 관리: 정책 값 편집(영향 미리보기 → 메모와 함께 저장), 버전 이력, 되돌리기
export default async function AdminRulesPage({ params }: PageProps<"/[lang]/admin/rules">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.rulesAdmin.title} subtitle={dict.rulesAdmin.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Rules lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Rules({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  await requireAdmin(lang);
  await ensurePolicy(true);
  const t = dict.rulesAdmin;
  const current = policyVersion();
  const history = await db.rulePolicy.findMany({ orderBy: { version: "desc" }, take: 30 });
  const users = new Map((await db.user.findMany({ where: { id: { in: history.map((h) => h.createdById ?? "") } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_300px]">
      <RulesForm key={current} policy={policy()} dict={dict} />
      <Card className="p-5">
        <h2 className="mb-3 font-semibold">{t.history}</h2>
        <ul className="space-y-3 text-sm">
          {history.map((h) => (
            <li key={h.id} className="border-b border-slate-100 pb-3 last:border-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">v{h.version}</span>
                {h.version === current ? (
                  <Pill tone="emerald">{t.active}</Pill>
                ) : (
                  <form action={revertRules}>
                    <input type="hidden" name="version" value={h.version} />
                    <button className="text-xs font-medium text-brand-700 hover:underline">{t.revert}</button>
                  </form>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-600">{h.note}</p>
              <p className="text-xs text-slate-400">
                {users.get(h.createdById ?? "") ?? ""} · {dateTime(h.createdAt, lang)}
              </p>
            </li>
          ))}
          <li className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500">v0 · {t.defaults}</span>
            {current === 0 ? (
              <Pill tone="emerald">{t.active}</Pill>
            ) : (
              <form action={revertRules}>
                <input type="hidden" name="version" value={0} />
                <button className="text-xs font-medium text-brand-700 hover:underline">{t.revert}</button>
              </form>
            )}
          </li>
        </ul>
      </Card>
    </div>
  );
}
