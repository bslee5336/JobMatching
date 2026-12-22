import type { Metadata } from "next";
import { pageMeta } from "@/lib/site";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth/session";
import { getCandidateProfile, toCandidateFacts } from "@/lib/candidate";
import {
  evaluate,
  listPublicAgencyServices,
  listPublicJobs,
  listPublicPrograms,
  type AnyOpportunity,
} from "@/lib/opportunities";
import { JOB_CATEGORIES, STUDY_LEVELS, isOneOf } from "@/lib/domain/catalog";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { Select, optionsOf } from "@/components/form";
import { EmptyState, PageHeader } from "@/components/PageHeader";
import { OpportunityCard } from "@/components/OpportunityCards";
import { btn, inputCls } from "@/components/ui";
import { listPublicLeads } from "@/lib/leads/public";
import { ExternalJobs } from "@/components/ExternalJobs";
import { SaveSearchForm } from "@/components/SavedForms";
import { db } from "@/lib/db";
import { isMeaningful, normalizeSearch, sameSearch } from "@/lib/domain/savedSearch";

const TABS = ["jobs", "agencies", "programs"] as const;
type Tab = (typeof TABS)[number];
type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim().slice(0, 100) : "");

export async function generateMetadata({ params }: PageProps<"/[lang]/opportunities">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const dict = await getDictionary(lang);
  return pageMeta(lang, "/opportunities", dict.opp.title, dict.opp.subtitle);
}

export default async function OpportunitiesPage({ params, searchParams }: PageProps<"/[lang]/opportunities">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.opp.title} subtitle={dict.opp.subtitle} />
      <Suspense fallback={<ListSkeleton />}>
        <Browse lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="grid animate-pulse gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="h-48 rounded-2xl bg-slate-200/70" />
      ))}
    </div>
  );
}

async function Browse({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<SP> }) {
  const sp = await searchParams;
  await connection(); // 마감 여부는 지금 시각으로 판단하므로 미리 만들어 두지 않는다
  const tab: Tab = isOneOf(TABS, sp.tab) ? sp.tab : "jobs";
  const q = one(sp.q);
  const country = isOneOf(["KR", "VN"] as const, sp.country) ? sp.country : "";
  const category = isOneOf(JOB_CATEGORIES, sp.category) ? sp.category : "";
  const level = isOneOf(STUDY_LEVELS, sp.level) ? sp.level : "";
  // ?visa=grad: 국내 대학 졸업생용 D-10·E-7 공고 (F4/F5 → F1)
  const grad = sp.visa === "grad";
  const t = dict.opp;

  // 마감 임박순 (공고·과정)
  const sort = sp.sort === "deadline" && tab !== "agencies" ? "deadline" : "";
  const opts = { page: Number(one(sp.page)) || 1, sort } as const;
  let list: { total: number; page: number; pages: number };
  let items: AnyOpportunity[];
  if (tab === "jobs") {
    const r = await listPublicJobs({ country, category, q, grad }, opts);
    list = r;
    items = r.rows.map((data) => ({ type: "JOB", data }));
  } else if (tab === "agencies") {
    const r = await listPublicAgencyServices(q, opts);
    list = r;
    items = r.rows.map((data) => ({ type: "AGENCY_SERVICE", data }));
  } else {
    const r = await listPublicPrograms({ level, q }, opts);
    list = r;
    items = r.rows.map((data) => ({ type: "UNIV_PROGRAM", data }));
  }
  const pageHref = (n: number) => `/${lang}/opportunities?${new URLSearchParams(Object.entries({ tab, country, category, level, q, visa: grad ? "grad" : "", sort, page: String(n) }).filter(([, v]) => v !== ""))}`;

  // 외부 공고는 직종·비자를 알 수 없으므로 그 조건으로 찾을 때는 보여 주지 않는다
  const external = tab === "jobs" && list.page === 1 && country !== "VN" && !category && !grad ? await listPublicLeads(q) : [];

  // 후보자로 로그인했으면 항목마다 규칙 엔진 결과를 붙인다
  const user = await getCurrentUser();
  const profile = user?.role === "CANDIDATE" ? await getCandidateProfile(user.id) : null;
  const facts = profile && user ? toCandidateFacts(profile, user.locale) : null;
  // 후보자: 지금 조건 저장(새 글 알림) — 이미 저장한 조건이면 안내만
  const filters = normalizeSearch({ tab, country, category, level, q, grad });
  const saved = user?.role === "CANDIDATE" && isMeaningful(filters) ? await db.savedSearch.findMany({ where: { userId: user.id }, select: { tab: true, params: true } }) : null;
  const alreadySaved = saved?.some((x) => sameSearch(normalizeSearch({ ...(x.params as object), tab: x.tab }), filters)) ?? false;

  return (
    <div className="space-y-6">
      <nav className="flex gap-1 overflow-x-auto rounded-2xl border bg-white p-1 shadow-card">
        {TABS.map((k) => (
          <Link
            key={k}
            href={`/${lang}/opportunities?tab=${k}`}
            className={`flex-1 rounded-xl px-4 py-2.5 text-center text-sm font-semibold whitespace-nowrap transition-colors ${
              tab === k ? "bg-brand-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            {t.tabs[k]}
          </Link>
        ))}
      </nav>

      <form className="grid gap-3 rounded-2xl border bg-white p-4 shadow-card sm:grid-cols-[1fr_1fr_1.4fr_auto] sm:items-end">
        <input type="hidden" name="tab" value={tab} />
        {tab === "jobs" && (
          <>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium text-slate-700">{t.filters.country}</span>
              <Select name="country" options={[{ value: "KR", label: t.workIn.KR }, { value: "VN", label: t.workIn.VN }]} defaultValue={country} placeholder={t.filters.all} />
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium text-slate-700">{t.filters.category}</span>
              <Select name="category" options={optionsOf(JOB_CATEGORIES, dict.enums.jobCategory)} defaultValue={category} placeholder={t.filters.all} />
            </label>
          </>
        )}
        {tab === "jobs" && (
          <label className="flex items-center gap-2 text-sm sm:col-span-4">
            <input type="checkbox" name="visa" value="grad" defaultChecked={grad} className="size-4 accent-brand-600" />
            <span className="text-slate-700">{dict.grad.filter}</span>
          </label>
        )}
        {tab !== "agencies" && (
          <label className="flex items-center gap-2 text-sm sm:col-span-4">
            <input type="checkbox" name="sort" value="deadline" defaultChecked={!!sort} className="size-4 accent-brand-600" />
            <span className="text-slate-700">{dict.deadline.sort}</span>
          </label>
        )}
        {tab === "programs" && (
          <div className="sm:col-span-4">
            <Link href={`/${lang}/pathways`} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
              {dict.pathway.browseLink} →
            </Link>
          </div>
        )}
        {tab === "programs" && (
          <label className="space-y-1.5 text-sm sm:col-span-2">
            <span className="font-medium text-slate-700">{t.filters.level}</span>
            <Select name="level" options={optionsOf(STUDY_LEVELS, dict.enums.studyLevel)} defaultValue={level} placeholder={t.filters.all} />
          </label>
        )}
        <label className={`space-y-1.5 text-sm ${tab === "agencies" ? "sm:col-span-3" : ""}`}>
          <span className="font-medium text-slate-700">{t.filters.search}</span>
          <input name="q" defaultValue={q} placeholder={t.filters.searchPh} className={inputCls} />
        </label>
        <button className={`${btn.base} ${btn.primary} h-11 px-5 text-sm`}>{t.filters.apply}</button>
      </form>

      {!user && <p className="text-sm text-slate-500">{t.loginToCheck}</p>}
      {saved &&
        (alreadySaved ? (
          <p className="text-sm text-slate-500">
            {dict.saved.already}{" "}
            <Link href={`/${lang}/saved`} className="font-medium text-brand-700 hover:underline">
              {dict.saved.manage}
            </Link>
          </p>
        ) : (
          <SaveSearchForm filters={filters} dict={dict} />
        ))}

      {items.length === 0 ? (
        <EmptyState>{t.empty}</EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((opp) => (
            <OpportunityCard key={opp.data.id} opp={opp} dict={dict} lang={lang} verdict={facts ? evaluate(facts, opp) : undefined} />
          ))}
        </div>
      )}
      {list.pages > 1 && (
        <nav className="flex items-center justify-center gap-4 text-sm" aria-label={t.pages}>
          {list.page > 1 && (
            <Link href={pageHref(list.page - 1)} rel="prev" className={`${btn.base} ${btn.secondary} ${btn.md}`}>
              {dict.hiring.prev}
            </Link>
          )}
          <span className="text-slate-600 tabular-nums">
            {list.page} / {list.pages}
          </span>
          {list.page < list.pages && (
            <Link href={pageHref(list.page + 1)} rel="next" className={`${btn.base} ${btn.secondary} ${btn.md}`}>
              {dict.hiring.next}
            </Link>
          )}
        </nav>
      )}
      {external.length > 0 && <ExternalJobs jobs={external} lang={lang} dict={dict} />}
    </div>
  );
}
