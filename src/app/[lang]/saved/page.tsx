import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireCandidate } from "@/lib/auth/org";
import { getCandidateProfile, toCandidateFacts } from "@/lib/candidate";
import { evaluate, loadOpportunityMap } from "@/lib/opportunities";
import { deleteSavedSearch, toggleBookmark, toggleSearchAlert } from "@/app/actions/saved";
import { MAX_SAVED_SEARCHES, normalizeSearch, searchPath } from "@/lib/domain/savedSearch";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date, fill } from "@/lib/format";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { OpportunityCard } from "@/components/OpportunityCards";
import { isPast } from "@/lib/domain/deadline";
import { Pill } from "@/components/Pill";
import { Card, Icon, btn } from "@/components/ui";

// CA-09 관심 저장: 저장한 검색(새 글 알림)과 찜한 공고·과정
export default async function SavedPage({ params }: PageProps<"/[lang]/saved">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.saved.title} subtitle={dict.saved.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Saved lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Saved({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const user = await requireCandidate(lang);
  const t = dict.saved;
  const [searches, marks, profile] = await Promise.all([
    db.savedSearch.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" } }),
    db.bookmark.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" } }),
    getCandidateProfile(user.id),
  ]);
  const opps = await loadOpportunityMap(marks);
  const facts = profile ? toCandidateFacts(profile, user.locale) : null;

  return (
    <div className="space-y-10">
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
            {t.searches} ({searches.length}/{MAX_SAVED_SEARCHES})
          </h2>
          <Link href={`/${lang}/opportunities`} className="text-sm font-medium text-brand-700 hover:underline">
            {t.newSearch} →
          </Link>
        </div>
        {searches.length === 0 && <EmptyState>{t.noSearches}</EmptyState>}
        {searches.map((s) => {
          const f = normalizeSearch({ ...(s.params as object), tab: s.tab });
          return (
            <Card key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <Link href={`/${lang}${searchPath(f)}`} className="font-semibold hover:text-brand-700">
                  {s.label}
                </Link>
                <p className="text-xs text-slate-500">
                  {fill(t.savedOn, { date: date(s.createdAt, lang) })}
                  {s.lastNotifiedAt ? ` · ${fill(t.lastAlert, { date: date(s.lastNotifiedAt, lang) })}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <form action={toggleSearchAlert}>
                  <input type="hidden" name="id" value={s.id} />
                  <button aria-pressed={s.alert} className={`${btn.base} h-8 px-3 text-xs ${s.alert ? "bg-brand-50 text-brand-700 hover:bg-brand-100" : btn.secondary}`}>
                    <Icon name="bell" className="size-3.5" />
                    {s.alert ? t.alertOn : t.alertOff}
                  </button>
                </form>
                <form action={deleteSavedSearch}>
                  <input type="hidden" name="id" value={s.id} />
                  <button className="text-xs text-red-600 hover:underline">{t.remove}</button>
                </form>
              </div>
            </Card>
          );
        })}
        <p className="text-xs text-slate-500">{t.alertHelp}</p>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
          {t.bookmarks} ({marks.length})
        </h2>
        {marks.length === 0 && <EmptyState>{t.noBookmarks}</EmptyState>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {marks.map((b) => {
            const opp = opps.get(b.oppId);
            const open = opp && opp.data.status === "OPEN" && opp.data.org.verifyStatus === "VERIFIED" && (opp.type === "AGENCY_SERVICE" || !isPast(opp.data.closesAt));
            return (
              <div key={b.id} className="space-y-2">
                {opp && open ? (
                  <OpportunityCard opp={opp} dict={dict} lang={lang} verdict={facts ? evaluate(facts, opp) : undefined} />
                ) : (
                  <Card className="p-5 text-sm text-slate-500">
                    <p className="font-semibold text-slate-700">{opp?.data.title ?? "—"}</p>
                    <Pill tone="slate" className="mt-2">
                      {t.closed}
                    </Pill>
                  </Card>
                )}
                <form action={toggleBookmark} className="text-right">
                  <input type="hidden" name="oppType" value={b.oppType} />
                  <input type="hidden" name="oppId" value={b.oppId} />
                  <button className="text-xs text-slate-500 hover:text-red-600">{t.unbookmark}</button>
                </form>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
