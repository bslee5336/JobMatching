import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date, fill } from "@/lib/format";
import { JOB_CATEGORIES, isOneOf } from "@/lib/domain/catalog";
import { LEAD_KINDS, LEAD_STATUSES, leadActions, mentionsE9, type LeadData, type LeadKind, type LeadSource, type LeadStatus } from "@/lib/domain/leads";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill, type Tone } from "@/components/Pill";
import { LeadReview } from "@/components/LeadForms";
import { optionsOf } from "@/components/form";
import { Card, btn, inputCls } from "@/components/ui";

type SP = Record<string, string | string[] | undefined>;
const PAGE = 30;
const TONE: Record<LeadStatus, Tone> = { NEW: "amber", APPROVED: "emerald", INVITED: "violet", JOINED: "brand", DISMISSED: "slate", EXPIRED: "slate" };

// Phase 9 공개 데이터 검수: 종류 → 상태별로 보고 공개·등록 요청·초안·제외
export default async function AdminLeadsPage({ params, searchParams }: PageProps<"/[lang]/admin/leads">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader
        title={dict.leads.title}
        subtitle={dict.leads.subtitle}
        actions={
          <Link href={`/${lang}/admin/leads/sources`} className={`${btn.base} ${btn.secondary} ${btn.md}`}>
            {dict.leads.sourcesTitle}
          </Link>
        }
      />
      <Suspense fallback={<PageSkeleton />}>
        <Leads lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const chip = (on: boolean) => `inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition ${on ? "bg-slate-900 text-white" : "border bg-white text-slate-600 hover:bg-slate-50"}`;

async function Leads({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<SP> }) {
  await requireAdmin(lang);
  const sp = await searchParams;
  const t = dict.leads;
  const kind: LeadKind = isOneOf(LEAD_KINDS, sp.kind) ? sp.kind : "JOB";
  const status = isOneOf(LEAD_STATUSES, sp.status) ? sp.status : sp.status === "ALL" ? null : "NEW";
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const ieqas = kind === "UNIVERSITY" && sp.ieqas === "1";
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const c = { contains: q, mode: "insensitive" as const };
  const base = {
    kind,
    AND: [...(q ? [{ OR: [{ title: c }, { orgName: c }, { nameEn: c }, { region: c }] }] : []), ...(ieqas ? [{ OR: [{ ieqasDegree: true }, { ieqasLang: true }] }] : [])],
  };
  const where = { ...base, ...(status ? { status } : {}) };
  const [rows, total, byStatus, waiting] = await Promise.all([
    db.externalLead.findMany({
      where,
      orderBy: kind === "UNIVERSITY" ? [{ foreignStudents: { sort: "desc", nulls: "last" } }, { title: "asc" }] : kind === "COMPANY" ? [{ title: "asc" }, { id: "asc" }] : [{ firstSeenAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * PAGE,
      take: PAGE,
      include: { org: { select: { nameKo: true } } },
    }),
    db.externalLead.count({ where }),
    db.externalLead.groupBy({ by: ["status"], where: base, _count: true }),
    db.externalLead.groupBy({ by: ["kind"], where: { status: "NEW" }, _count: true }),
  ]);
  const n = new Map(byStatus.map((s) => [s.status, s._count]));
  const w = new Map(waiting.map((s) => [s.kind, s._count]));
  const href = (o: Record<string, string>) => `/${lang}/admin/leads?${new URLSearchParams({ kind, status: status ?? "ALL", ...(q ? { q } : {}), ...(ieqas ? { ieqas: "1" } : {}), ...o })}`;
  const categories = optionsOf(JOB_CATEGORIES, dict.enums.jobCategory);

  return (
    <div className="space-y-5">
      <nav className="flex gap-1 overflow-x-auto rounded-2xl border bg-white p-1 shadow-card">
        {LEAD_KINDS.map((k) => (
          <Link key={k} href={`/${lang}/admin/leads?kind=${k}`} className={`flex-1 rounded-xl px-4 py-2.5 text-center text-sm font-semibold whitespace-nowrap ${k === kind ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>
            {t.kinds[k]} {w.get(k) ?? 0}
          </Link>
        ))}
      </nav>
      <div className="flex flex-wrap gap-2">
        {LEAD_STATUSES.map((s) => (
          <Link key={s} href={href({ status: s })} className={chip(s === status)}>
            {t.statuses[s]} <span className="text-xs opacity-70">{n.get(s) ?? 0}</span>
          </Link>
        ))}
        <Link href={href({ status: "ALL" })} className={chip(status === null)}>
          {t.all}
        </Link>
      </div>
      <form className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="status" value={status ?? "ALL"} />
        <input name="q" defaultValue={q} placeholder={t.search} aria-label={t.search} className={`${inputCls} min-w-48 flex-1`} />
        {kind === "UNIVERSITY" && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" name="ieqas" value="1" defaultChecked={ieqas} className="size-4 accent-brand-600" />
            {t.ieqasOnly}
          </label>
        )}
        <button className={`${btn.base} ${btn.secondary} h-11 px-5 text-sm`}>{t.searchBtn}</button>
      </form>

      {rows.length === 0 && <EmptyState>{t.empty}</EmptyState>}
      {rows.map((l) => {
        const d = l.data as LeadData;
        const facts = Object.entries(t.fields).filter(([k]) => d[k as keyof LeadData]);
        return (
          <Card key={l.id} className="space-y-3 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={TONE[l.status as LeadStatus]}>{t.statuses[l.status as LeadStatus]}</Pill>
              {l.ieqasDegree && <Pill tone="emerald">{t.ieqasDegree}</Pill>}
              {l.ieqasLang && <Pill tone="emerald">{t.ieqasLang}</Pill>}
              <span className="text-xs text-slate-500">
                {d.feed ?? t.sources[l.source as LeadSource]} · {t.collected} {date(l.firstSeenAt, lang)}
              </span>
            </div>
            <div>
              <h2 className="font-semibold break-words text-slate-900">{l.title}</h2>
              <p className="mt-0.5 text-sm text-slate-600">{[l.orgName !== l.title ? l.orgName : null, l.nameEn !== l.title ? l.nameEn : null, l.region].filter(Boolean).join(" · ")}</p>
            </div>
            {d.summary && <p className="text-sm break-words text-slate-700">{d.summary}</p>}
            {(facts.length > 0 || l.foreignStudents !== null || l.closesAt) && (
              <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                {facts.map(([k, label]) => (
                  <div key={k} className="flex gap-1.5">
                    <dt className="text-slate-500">{label}</dt>
                    <dd className="text-slate-800">{String(d[k as keyof LeadData])}</dd>
                  </div>
                ))}
                {l.foreignStudents !== null && <div className="text-slate-800">{fill(t.foreign, { n: l.foreignStudents.toLocaleString("en-US"), year: l.foreignYear ?? "" })}</div>}
                {l.closesAt && (
                  <div className="flex gap-1.5">
                    <dt className="text-slate-500">{t.closes}</dt>
                    <dd className="text-slate-800">{date(l.closesAt, lang)}</dd>
                  </div>
                )}
              </dl>
            )}
            {l.org && (
              <p className="text-sm text-slate-700">
                {t.linkedOrg}: <strong>{l.org.nameKo}</strong>
              </p>
            )}
            {l.kind === "JOB" && mentionsE9(l.title) && <p className="text-sm text-red-700">{t.e9}</p>}
            {l.url && (
              <a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-block text-sm font-medium text-brand-700 hover:underline">
                {t.original}
              </a>
            )}
            <LeadReview id={l.id} kind={l.kind} actions={leadActions(l)} lang={lang} dict={dict} categories={categories} />
          </Card>
        );
      })}
      {total > PAGE && (
        <div className="flex items-center justify-center gap-4 text-sm">
          {page > 1 && (
            <Link href={href({ page: String(page - 1) })} className="font-medium text-brand-700 hover:underline">
              {t.prev}
            </Link>
          )}
          <span className="text-slate-500">
            {page} / {Math.ceil(total / PAGE)}
          </span>
          {page * PAGE < total && (
            <Link href={href({ page: String(page + 1) })} className="font-medium text-brand-700 hover:underline">
              {t.next}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
