import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/auth/org";
import { searchCandidates, type BlindCandidate } from "@/lib/candidateSearch";
import { candidateAlias, inviteState, parseFilters, searchSideOf, topikOf } from "@/lib/domain/hiring";
import { COUNTRIES, EDU_LEVELS, JOB_CATEGORIES, STUDY_LEVELS } from "@/lib/domain/catalog";
import { INTERNAL_TEST } from "@/lib/domain/levelTest";
import { loadOpportunityMap } from "@/lib/opportunities";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date, fill } from "@/lib/format";
import { InviteCandidateForm } from "@/components/HiringForms";
import { Alert, Field, Select, optionsOf } from "@/components/form";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { Card, btn, inputCls } from "@/components/ui";

type SP = Record<string, string | string[] | undefined>;

export default async function CandidatesPage({ params, searchParams }: PageProps<"/[lang]/org/candidates">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.hiring.searchTitle} subtitle={dict.hiring.searchSubtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Candidates lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Candidates({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<SP> }) {
  const { org } = await requireOrg(lang);
  const t = dict.hiring;
  const e = dict.enums;
  const side = searchSideOf(org.type);
  if (!side) return <EmptyState>{dict.orgOpp.unsupported}</EmptyState>;
  if (org.verifyStatus !== "VERIFIED") return <EmptyState>{t.needVerified}</EmptyState>;

  const sp = await searchParams;
  const f = parseFilters(sp);
  const oppWhere = { where: { orgId: org.id, status: "OPEN" }, select: { id: true, title: true }, orderBy: { createdAt: "desc" as const } };
  const [result, opps, sent] = await Promise.all([
    searchCandidates(side, f, Number(sp.page) || 1),
    side === "JOB" ? db.jobPosting.findMany(oppWhere) : db.universityProgram.findMany(oppWhere),
    db.invitation.findMany({ where: { orgId: org.id }, orderBy: { createdAt: "desc" }, take: 50 }),
  ]);
  const sentOpps = await loadOpportunityMap(sent);
  const query = (page: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(f)) if (v !== undefined) q.set(k, v === true ? "1" : String(v));
    q.set("page", String(page));
    return `/${lang}/org/candidates?${q}`;
  };

  return (
    <div className="space-y-6">
      <Card className="p-5">
        <form method="get" className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {side === "JOB" ? (
              <>
                <Field label={t.country}>
                  <Select name="country" defaultValue={f.country} placeholder={t.any} options={optionsOf(COUNTRIES, dict.countries)} />
                </Field>
                <Field label={dict.profile.fields.jobCategories}>
                  <Select name="category" defaultValue={f.category} placeholder={t.any} options={optionsOf(JOB_CATEGORIES, e.jobCategory)} />
                </Field>
              </>
            ) : (
              <Field label={dict.profile.fields.studyLevels}>
                <Select name="studyLevel" defaultValue={f.studyLevel} placeholder={t.any} options={optionsOf(STUDY_LEVELS, e.studyLevel)} />
              </Field>
            )}
            <Field label={t.minTopik}>
              <Select name="minTopik" defaultValue={f.minTopik?.toString()} placeholder={t.any} options={[1, 2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: `TOPIK ${n}+` }))} />
            </Field>
            <Field label={t.minEdu}>
              <Select name="minEdu" defaultValue={f.minEdu} placeholder={t.any} options={optionsOf(EDU_LEVELS, e.edu)} />
            </Field>
            <Field label={t.minExp}>
              <input name="minExp" type="number" min={0} max={600} defaultValue={f.minExp} className={inputCls} />
            </Field>
            <Field label={side === "JOB" ? t.keywordJob : t.keywordStudy}>
              <input name="q" maxLength={60} defaultValue={f.q} className={inputCls} />
            </Field>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" name="verified" value="1" defaultChecked={f.verified} className="size-4 accent-brand-600" />
              {t.verifiedOnly}
            </label>
            <button className={`${btn.base} ${btn.primary} ${btn.md}`}>{t.search}</button>
          </div>
        </form>
      </Card>

      <Alert tone="info">{t.blindNote}</Alert>
      {opps.length === 0 && <Alert tone="info">{t.noOpenOpp}</Alert>}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-600">{fill(t.results, { n: result.total })}</h2>
        {result.rows.length === 0 ? (
          <EmptyState>{t.noResults}</EmptyState>
        ) : (
          <ul className="space-y-3">
            {result.rows.map((c) => (
              <li key={c.id}>
                <Card className="space-y-3 p-5">
                  <Blind c={c} alias={fill(t.alias, { code: candidateAlias(org.id, c.id) })} side={side} dict={dict} />
                  {opps.length > 0 && <InviteCandidateForm candidateId={c.id} opps={opps} dict={dict} />}
                </Card>
              </li>
            ))}
          </ul>
        )}
        {result.pages > 1 && (
          <nav className="flex items-center justify-center gap-4 text-sm">
            {result.page > 1 && (
              <Link href={query(result.page - 1)} className="text-brand-700 hover:underline">
                {t.prev}
              </Link>
            )}
            <span className="text-slate-500">
              {result.page} / {result.pages}
            </span>
            {result.page < result.pages && (
              <Link href={query(result.page + 1)} className="text-brand-700 hover:underline">
                {t.next}
              </Link>
            )}
          </nav>
        )}
      </section>

      {sent.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-600">{t.sentTitle}</h2>
          <Card>
            <ul className="divide-y text-sm">
              {sent.map((i) => {
                const st = inviteState(i) as keyof typeof t.inviteStatus;
                return (
                  <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                    <span>
                      <span className="font-medium">{fill(t.alias, { code: candidateAlias(org.id, i.candidateId) })}</span>
                      <span className="text-slate-500">
                        {" "}
                        · {sentOpps.get(i.oppId)?.data.title ?? "—"} · {date(i.createdAt, lang)}
                      </span>
                    </span>
                    <Pill tone={st === "ACCEPTED" ? "emerald" : st === "PENDING" ? "amber" : "slate"}>{t.inviteStatus[st]}</Pill>
                  </li>
                );
              })}
            </ul>
          </Card>
        </section>
      )}
    </div>
  );
}

function Blind({ c, alias, side, dict }: { c: BlindCandidate; alias: string; side: "JOB" | "STUDY"; dict: Dictionary }) {
  const t = dict.hiring;
  const e = dict.enums;
  const topik = topikOf(c);
  const ielts = Math.max(0, ...c.languageScores.filter((s) => s.test === "IELTS" && s.verified !== "REJECTED").map((s) => s.score ?? 0));
  const internal = c.languageScores.find((s) => s.test === INTERNAL_TEST)?.level;
  const ok = (v: unknown) => (v ? ` ✓ ${dict.docs.verifiedBadge}` : "");
  const wants =
    side === "JOB"
      ? [...(c.jobPreference?.workCountries ?? []).map((x) => dict.countries[x as "KR" | "VN"] ?? x), ...(c.jobPreference?.jobCategories ?? []).map((x) => e.jobCategory[x as keyof typeof e.jobCategory] ?? x)]
      : [...(c.studyPreference?.levels ?? []).map((x) => e.studyLevel[x as keyof typeof e.studyLevel] ?? x), ...(c.studyPreference?.majors ?? []), ...(c.studyPreference?.intake ? [c.studyPreference.intake] : [])];
  return (
    <div className="space-y-2">
      <p className="font-semibold">{alias}</p>
      <div className="flex flex-wrap gap-1.5">
        {c.highestEdu && (
          <Pill tone={c.eduVerifiedAt ? "emerald" : "slate"}>
            {e.edu[c.highestEdu as keyof typeof e.edu]}
            {ok(c.eduVerifiedAt)}
          </Pill>
        )}
        {c.experienceMonths != null && (
          <Pill tone={c.expVerifiedAt ? "emerald" : "slate"}>
            {fill(dict.match.expMonths, { n: c.experienceMonths })}
            {ok(c.expVerifiedAt)}
          </Pill>
        )}
        {topik > 0 && (
          <Pill tone={topikOf(c, true) === topik ? "emerald" : "brand"}>
            TOPIK {topik}
            {ok(topikOf(c, true) === topik)}
          </Pill>
        )}
        {ielts > 0 && <Pill tone="brand">IELTS {ielts}</Pill>}
        {internal != null && internal > 0 && <Pill>{fill(dict.levelTest.pill, { n: internal })}</Pill>}
        {c.skills.slice(0, 8).map((s) => (
          <Pill key={s}>{s}</Pill>
        ))}
      </div>
      {wants.length > 0 && (
        <p className="text-xs text-slate-600">
          {t.wants}: {wants.join(", ")}
        </p>
      )}
    </div>
  );
}
