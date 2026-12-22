import { policy } from "@/lib/rules";
import { ReportButton } from "@/components/ReportButton";
import { toggleBookmark } from "@/app/actions/saved";
import { declineInvitation } from "@/app/actions/hiring";
import { guardianBlocks } from "@/lib/guardian";
import { Alert } from "@/components/form";
import { AgencyTrust } from "@/components/AgencyTrust";
import type { Metadata } from "next";
import { jobPostingLd, ldJson, pageMeta } from "@/lib/site";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { getCandidateProfile, toCandidateFacts } from "@/lib/candidate";
import { evaluate, getOpportunity, orgName, type AnyOpportunity } from "@/lib/opportunities";
import { SLUG_OPP, type StudyLevel } from "@/lib/domain/catalog";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { fill, money } from "@/lib/format";
import { ApplyForm } from "@/components/ApplyForm";
import { listOpenPathways } from "@/lib/pathways";
import { EligibilityPanel } from "@/components/EligibilityPanel";
import { OppFacts } from "@/components/OpportunityCards";
import { PageSkeleton } from "@/components/PageHeader";
import { DeadlinePill } from "@/components/DeadlinePill";
import { Pill, statusTone } from "@/components/Pill";
import { Card, Icon, btn } from "@/components/ui";

export async function generateMetadata({ params }: PageProps<"/[lang]/opportunities/[type]/[id]">): Promise<Metadata> {
  const { lang, type: slug, id } = await params;
  const type = SLUG_OPP[slug];
  if (!isLocale(lang) || !type) return {};
  await connection();
  const opp = await getOpportunity(type, id, true);
  if (!opp) return { robots: { index: false } };
  const d = opp.data;
  const translated = ((d.translations ?? {}) as Record<string, string>)[lang];
  return pageMeta(lang, `/opportunities/${slug}/${id}`, `${d.title} · ${orgName(d.org, lang)}`, (d.descLang === lang ? d.description : translated) || d.description || d.title);
}

export default function OpportunityDetailPage({ params }: PageProps<"/[lang]/opportunities/[type]/[id]">) {
  // [type]/[id]는 요청 시점에만 알 수 있으므로 params는 Suspense 안에서 읽는다
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Suspense fallback={<PageSkeleton />}>
        <Detail params={params} />
      </Suspense>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-medium text-slate-800">{children}</dd>
    </div>
  );
}

/** 유형별 요건·조건 표 */
function Requirements({ opp, dict, lang }: { opp: AnyOpportunity; dict: Dictionary; lang: Locale }) {
  const t = dict.opp;
  const e = dict.enums;
  const none = dict.orgOpp.fields.none;
  if (opp.type === "JOB") {
    const j = opp.data;
    return (
      <dl className="divide-y">
        {j.workCountry === "KR" && <Row label={t.visas}>{j.visaTypes.join(", ")}</Row>}
        <Row label={t.minEdu}>{j.minEdu ? e.edu[j.minEdu as keyof typeof e.edu] : none}</Row>
        <Row label={t.minExp}>{j.minExperienceMonths ? `${j.minExperienceMonths} ${t.months}` : none}</Row>
        <Row label={t.minTopik}>{j.minTopik ? `${j.minTopik}${t.level}` : none}</Row>
        <Row label={t.housing}>{j.housing ? "✓" : "—"}</Row>
        {j.headcount && <Row label={dict.deadline.headcount}>{j.headcount}</Row>}
      </dl>
    );
  }
  if (opp.type === "AGENCY_SERVICE") {
    const s = opp.data;
    return (
      <dl className="divide-y">
        <Row label={t.fee}>{money(s.feeAmount, s.feeCurrency, lang)}</Row>
        <Row label={t.scope}>{s.scope.map((x) => e.agencyScope[x as keyof typeof e.agencyScope] ?? x).join(", ")}</Row>
        <Row label={t.langs}>{s.consultLangs.map((x) => e.locale[x as keyof typeof e.locale] ?? x).join(", ")}</Row>
        <Row label={t.branches}>{s.branches.join(", ") || "—"}</Row>
        <Row label={t.online}>{s.online ? "✓" : "—"}</Row>
      </dl>
    );
  }
  const p = opp.data;
  const scholarships = Array.isArray(p.scholarships) ? (p.scholarships as { name?: string }[]).map((x) => x?.name).filter(Boolean) : [];
  return (
    <dl className="divide-y">
      <Row label={t.minEdu}>{e.edu[(p.minEdu || policy().defaultMinEdu[p.level as StudyLevel]) as keyof typeof e.edu]}</Row>
      {!!(p.minTopik || p.minIelts) && (
        <Row label={`${t.minTopik} / ${t.minIelts}`}>{[p.minTopik ? `TOPIK ${p.minTopik}` : "", p.minIelts ? `IELTS ${p.minIelts}` : ""].filter(Boolean).join(" / ")}</Row>
      )}
      {p.minGpa ? <Row label={t.minGpa}>{p.minGpa}</Row> : null}
      {p.minFundsUsd ? <Row label={t.minFunds}>{money(p.minFundsUsd, "USD", lang)}</Row> : null}
      <Row label={t.tuition}>
        {money(p.tuitionKrwPerSem, "KRW", lang)}
        {t.perSem}
      </Row>
      {p.dormKrwPerSem ? (
        <Row label={t.dorm}>
          {money(p.dormKrwPerSem, "KRW", lang)}
          {t.perSem}
        </Row>
      ) : null}
      {p.headcount && <Row label={dict.deadline.headcount}>{p.headcount}</Row>}
      {p.durationWeeks ? <Row label={t.duration}>{`${p.durationWeeks} ${t.weeks}`}</Row> : null}
      {scholarships.length > 0 && <Row label={t.scholarships}>{scholarships.join(", ")}</Row>}
    </dl>
  );
}

async function Detail({ params }: { params: Promise<{ lang: string; type: string; id: string }> }) {
  const { lang, type: slug, id } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const type = SLUG_OPP[slug];
  if (!type) notFound();
  await connection(); // 마감 여부는 지금 시각으로 판단한다
  const opp = await getOpportunity(type, id, true);
  if (!opp) notFound();

  const t = dict.opp;
  const org = opp.data.org;
  const name = orgName(org, lang);
  const user = await getCurrentUser();
  const profile = user?.role === "CANDIDATE" ? await getCandidateProfile(user.id) : null;
  const verdict = profile && user ? evaluate(toCandidateFacts(profile, user.locale), opp) : null;

  // 이미 신청했는지
  let existing: { status: string; kind: "app" | "eng" } | null = null;
  if (profile) {
    if (type === "AGENCY_SERVICE") {
      const e = await db.agencyEngagement.findUnique({ where: { candidateId_serviceId: { candidateId: profile.id, serviceId: id } } });
      if (e) existing = { status: e.status, kind: "eng" };
    } else {
      const a = await db.application.findUnique({ where: { candidateId_oppType_oppId: { candidateId: profile.id, oppType: type, oppId: id } } });
      if (a) existing = { status: a.status, kind: "app" };
    }
  }

  const invite = profile ? await db.invitation.findFirst({ where: { candidateId: profile.id, oppType: type, oppId: id, status: "PENDING", expiresAt: { gt: new Date() } }, select: { id: true, message: true } }) : null;
  const needGuardian = profile ? await guardianBlocks(profile, type) : false;
  const bookmarked = profile && user ? !!(await db.bookmark.findUnique({ where: { userId_oppType_oppId: { userId: user.id, oppType: type, oppId: id } } })) : false;
  const descLang = opp.data.descLang;
  // 설명 번역(C-04): 보는 사람 언어 번역이 있으면 그것을 먼저, 원문은 펼쳐 보기
  const translated = descLang !== lang ? ((opp.data.translations ?? {}) as Record<string, string>)[lang] : undefined;
  // 유학원 서비스: 제휴(ACTIVE) 대학
  // 이 과정이 들어 있는 Pathway 패키지 (어학 단계면 패키지로 지원할 수 있다)
  const pathways = type === "UNIV_PROGRAM" ? await listOpenPathways({ programId: id }) : [];
  const startable = pathways.filter((pw) => pw.langProgramId === id).map((pw) => ({ id: pw.id, label: pw.title }));
  const partnerUnivs =
    type === "AGENCY_SERVICE"
      ? await db.agencyPartnership.findMany({ where: { agencyOrgId: org.id, status: "ACTIVE", university: { verifyStatus: "VERIFIED" } }, include: { university: { select: { nameKo: true, nameVi: true, nameEn: true } } } })
      : [];

  return (
    <div className="space-y-6">
      {opp.type === "JOB" && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(jobPostingLd(opp.data, name)) }} />}
      <Link href={`/${lang}/opportunities?tab=${slug}`} className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
        <Icon name="arrow" className="size-4 rotate-180" />
        {t.back}
      </Link>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card className="p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone="brand">{dict.enums.oppType[type]}</Pill>
              <Pill tone="emerald">
                <Icon name="shield" className="size-3.5" />
                {t.verified}
              </Pill>
              {opp.type !== "AGENCY_SERVICE" && <DeadlinePill closesAt={opp.data.closesAt} dict={dict} lang={lang} />}
            </div>
            {profile && (
              <form action={toggleBookmark} className="float-right">
                <input type="hidden" name="oppType" value={type} />
                <input type="hidden" name="oppId" value={id} />
                <button aria-pressed={bookmarked} className={`${btn.base} h-9 px-3 text-sm ${bookmarked ? "bg-rose-50 text-rose-600 hover:bg-rose-100" : btn.secondary}`}>
                  <Icon name="heart" className={`size-4 ${bookmarked ? "fill-current" : ""}`} />
                  {bookmarked ? dict.saved.bookmarked : dict.saved.bookmark}
                </button>
              </form>
            )}
            <h1 className="mt-3 text-2xl leading-tight font-bold tracking-tight text-slate-900 sm:text-3xl">{opp.data.title}</h1>
            <p className="mt-2 text-sm text-slate-600">
              <Link href={`/${lang}/orgs/${org.id}`} className="font-medium text-brand-700 hover:underline">
                {name}
              </Link>{" "}
              · {dict.countries[org.country as "KR" | "VN"] ?? org.country} {org.region}
            </p>
            <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2">
              <OppFacts opp={opp} dict={dict} lang={lang} />
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="font-semibold">{t.requirements}</h2>
            <div className="mt-3">
              <Requirements opp={opp} dict={dict} lang={lang} />
            </div>
          </Card>

          {opp.data.description && (
            <Card className="p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">{t.details}</h2>
                <span className="text-xs text-slate-500">
                  {t.origLang}: {dict.enums.locale[descLang]}
                  {translated ? ` · ${t.aiTranslated}` : descLang !== lang && ` · ${t.aiTranslateSoon}`}
                </span>
              </div>
              {translated ? (
                <>
                  <p className="mt-4 text-sm leading-7 whitespace-pre-line text-slate-700" lang={lang}>
                    {translated}
                  </p>
                  <details className="mt-4 rounded-xl bg-slate-50 p-3 text-sm">
                    <summary className="cursor-pointer text-xs font-medium text-slate-500">{t.showOriginal}</summary>
                    <p className="mt-2 leading-7 whitespace-pre-line text-slate-700" lang={descLang}>
                      {opp.data.description}
                    </p>
                  </details>
                </>
              ) : (
                <p className="mt-4 text-sm leading-7 whitespace-pre-line text-slate-700" lang={descLang}>
                  {opp.data.description}
                </p>
              )}
            </Card>
          )}

          {pathways.length > 0 && (
            <Card className="space-y-3 p-6">
              <h2 className="font-semibold">{dict.pathway.included}</h2>
              <ul className="space-y-2 text-sm">
                {pathways.map((pw) => (
                  <li key={pw.id} className="flex flex-wrap items-center gap-2">
                    <Pill tone="violet">{pw.title}</Pill>
                    <span className="text-slate-600">
                      {pw.lang.title} → {pw.degree.title}
                      {pw.minTopik ? ` (${fill(dict.pathway.condition, { n: pw.minTopik })})` : ""}
                    </span>
                  </li>
                ))}
              </ul>
              <Link href={`/${lang}/pathways`} className="text-sm font-medium text-brand-700 hover:underline">
                {dict.pathway.browseLink} →
              </Link>
            </Card>
          )}

          {type === "AGENCY_SERVICE" && <AgencyTrust agencyOrgId={org.id} lang={lang} dict={dict} />}

          {partnerUnivs.length > 0 && (
            <Card className="p-6">
              <h2 className="font-semibold">{t.partnerUniversities}</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {partnerUnivs.map((p) => (
                  <Pill key={p.id} tone="brand">
                    {orgName(p.university, lang)}
                  </Pill>
                ))}
              </div>
            </Card>
          )}
        </div>

        <aside className="space-y-5 lg:sticky lg:top-24">
          {invite && !existing && (
            <Card className="space-y-3 border-brand-200 bg-brand-50/60 p-5 text-sm">
              <p className="font-semibold text-brand-900">{fill(dict.hiring.invitedBanner, { org: name })}</p>
              {invite.message && <p className="whitespace-pre-line text-slate-700">{invite.message}</p>}
              <p className="text-xs text-slate-600">{dict.hiring.receivedHelp}</p>
              <form action={declineInvitation}>
                <input type="hidden" name="id" value={invite.id} />
                <button className="text-xs text-slate-600 hover:underline">{dict.hiring.decline}</button>
              </form>
            </Card>
          )}
          {verdict && (
            <Card className="p-5">
              <EligibilityPanel verdict={verdict} dict={dict} lang={lang} />
            </Card>
          )}
          <Card className="p-5">
            <h2 className="mb-4 font-semibold">{type === "AGENCY_SERVICE" ? dict.apply.requestTitle : dict.apply.applyTitle}</h2>
            {!user && (
              <div className="space-y-3">
                <p className="text-sm text-slate-600">{dict.apply.needCandidate}</p>
                <Link href={`/${lang}/login`} className={`${btn.base} ${btn.primary} ${btn.md} w-full`}>
                  {dict.common.login}
                </Link>
              </div>
            )}
            {user && user.role !== "CANDIDATE" && <p className="text-sm text-slate-600">{dict.apply.needCandidate}</p>}
            {profile && existing && (
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3 text-sm">
                  <span className="text-slate-600">{dict.apply.already}</span>
                  <Pill tone={statusTone(existing.status)}>
                    {existing.kind === "eng"
                      ? dict.enums.engStatus[existing.status as keyof typeof dict.enums.engStatus]
                      : dict.enums.appStatus[existing.status as keyof typeof dict.enums.appStatus]}
                  </Pill>
                </div>
                <Link href={`/${lang}/my/applications`} className={`${btn.base} ${btn.secondary} ${btn.md} w-full`}>
                  {dict.apply.viewMine}
                </Link>
              </div>
            )}
            {profile && !existing && verdict?.status === "INELIGIBLE" && <p className="text-sm text-red-700">{dict.apply.ineligible}</p>}
            {profile && !existing && verdict && verdict.status !== "INELIGIBLE" && needGuardian && (
              <div className="space-y-3">
                <Alert tone="info">{dict.guardian.needed}</Alert>
                <Link href={`/${lang}/profile#guardian`} className={`${btn.base} ${btn.primary} ${btn.md} w-full`}>
                  {dict.guardian.goRequest}
                </Link>
              </div>
            )}
            {profile && !existing && verdict && verdict.status !== "INELIGIBLE" && !needGuardian && <ApplyForm type={type} id={id} orgName={name} lang={lang} dict={dict} pathways={startable} />}
          </Card>
          {user && user.role !== "ADMIN" && <ReportButton targetType={type} targetId={id} dict={dict} />}
        </aside>
      </div>
    </div>
  );
}
