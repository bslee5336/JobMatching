import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { trafficReport } from "@/lib/traffic";
import { DailyBars } from "@/components/DailyBars";
import { orgName } from "@/lib/opportunities";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Card } from "@/components/ui";

// 운영 통계 (AD-04): 퍼널, 매칭·AI, 기관별 성과. 모두 집계값만 보여 준다.
export default async function AdminStatsPage({ params, searchParams }: PageProps<"/[lang]/admin/stats">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.stats.title} subtitle={dict.stats.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Stats lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const PERIODS = { "7": 7, "30": 30, "90": 90, all: 0 } as const;
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
const nf = (n: number, lang: Locale) => new Intl.NumberFormat(lang === "ko" ? "ko-KR" : lang === "vi" ? "vi-VN" : "en-US").format(n);

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </Card>
  );
}

function Bars({ rows, total }: { rows: { label: string; value: number }[]; total: number }) {
  return (
    <ul className="space-y-2 text-sm">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[9rem_1fr_3.5rem] items-center gap-3">
          <span className="truncate text-slate-600">{r.label}</span>
          <span className="h-2.5 rounded-full bg-slate-100">
            <span className="block h-2.5 rounded-full bg-brand-500" style={{ width: total ? `${Math.max(2, (r.value / total) * 100)}%` : 0 }} />
          </span>
          <span className="text-right text-slate-800 tabular-nums">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}

async function Stats({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin(lang);
  const t = dict.stats;
  const e = dict.enums;
  const sp = await searchParams;
  const key = (typeof sp.p === "string" && sp.p in PERIODS ? sp.p : "30") as keyof typeof PERIODS;
  const days = PERIODS[key];
  const since = days ? new Date(Date.now() - days * 86_400_000) : new Date(0);
  const created = { createdAt: { gte: since } };
  const x = dict.traffic;
  const span = days || 365;
  const traffic = await trafficReport(span);

  const [users, candidates, orgs, appsByStatus, engsByStatus, proxyApps, matches, feedback, aiRuns, conversations, escalated, notifs, emailed, messages] = await Promise.all([
    db.user.count({ where: created }),
    db.candidateProfile.count({ where: { user: created } }),
    db.organization.groupBy({ by: ["type", "verifyStatus"], _count: true }),
    db.application.groupBy({ by: ["status"], where: created, _count: true }),
    db.agencyEngagement.groupBy({ by: ["status"], where: created, _count: true }),
    db.application.count({ where: { ...created, submittedByAgencyId: { not: null } } }),
    db.match.groupBy({ by: ["direction", "source"], where: created, _count: true }),
    db.match.groupBy({ by: ["feedback"], where: { ...created, feedback: { not: null } }, _count: true }),
    db.aiRun.groupBy({ by: ["kind", "status"], where: { startedAt: { gte: since } }, _count: true, _sum: { inputTokens: true, outputTokens: true, cacheReadTokens: true, guardChecked: true, guardDropped: true } }),
    db.chatConversation.count({ where: created }),
    db.chatConversation.count({ where: { ...created, escalated: true } }),
    db.notification.count({ where: created }),
    db.notification.count({ where: { ...created, emailedAt: { not: null } } }),
    db.message.count({ where: created }),
  ]);

  // 추천 → 지원 전환: 추천(TO_CANDIDATE)을 받은 후보자·기회 쌍 중 실제 지원이 생긴 비율
  const recommended = await db.match.findMany({ where: { ...created, direction: "TO_CANDIDATE" }, select: { candidateId: true, oppId: true }, distinct: ["candidateId", "oppId"] });
  const appliedPairs = recommended.length
    ? await db.application.count({ where: { OR: recommended.slice(0, 2000).map((m) => ({ candidateId: m.candidateId, oppId: m.oppId })) } })
    : 0;

  const count = (rows: { status: string; _count: number }[], ...s: string[]) => rows.filter((r) => s.includes(r.status)).reduce((a, r) => a + r._count, 0);
  const appTotal = appsByStatus.reduce((a, r) => a + r._count, 0) - count(appsByStatus, "PENDING_STUDENT");
  const funnel = [
    { label: e.appStatus.SUBMITTED, value: appTotal },
    { label: e.appStatus.SCREENING, value: count(appsByStatus, "SCREENING", "INTERVIEW", "OFFERED", "ACCEPTED", "VISA_PROCESSING", "COMPLETED", "VISA_DENIED") },
    { label: e.appStatus.INTERVIEW, value: count(appsByStatus, "INTERVIEW", "OFFERED", "ACCEPTED", "VISA_PROCESSING", "COMPLETED", "VISA_DENIED") },
    { label: e.appStatus.OFFERED, value: count(appsByStatus, "OFFERED", "ACCEPTED", "VISA_PROCESSING", "COMPLETED", "VISA_DENIED") },
    { label: e.appStatus.ACCEPTED, value: count(appsByStatus, "ACCEPTED", "VISA_PROCESSING", "COMPLETED", "VISA_DENIED") },
    { label: e.appStatus.COMPLETED, value: count(appsByStatus, "COMPLETED") },
  ];
  const matchTotal = matches.reduce((a, r) => a + r._count, 0);
  const matchAi = matches.filter((m) => m.source === "AI").reduce((a, r) => a + r._count, 0);
  const up = feedback.find((f) => f.feedback === 1)?._count ?? 0;
  const down = feedback.find((f) => f.feedback === -1)?._count ?? 0;
  const runTotal = aiRuns.reduce((a, r) => a + r._count, 0);
  const runOk = aiRuns.filter((r) => r.status === "OK").reduce((a, r) => a + r._count, 0);
  const tokens = aiRuns.reduce((a, r) => a + (r._sum.inputTokens ?? 0) + (r._sum.outputTokens ?? 0), 0);
  const guardChecked = aiRuns.reduce((a, r) => a + (r._sum.guardChecked ?? 0), 0);
  const guardDropped = aiRuns.reduce((a, r) => a + (r._sum.guardDropped ?? 0), 0);
  const kinds = [...new Set(aiRuns.map((r) => r.kind))].sort();
  const statuses = ["OK", "FALLBACK_RULES", "REFUSED", "ERROR", "SKIPPED"];

  // 기관별 성과 (지원 수 상위 10)
  const byOrg = await db.application.groupBy({ by: ["orgId", "status"], where: { ...created, status: { not: "PENDING_STUDENT" } }, _count: true });
  const orgTotals = new Map<string, { total: number; screened: number; accepted: number }>();
  for (const r of byOrg) {
    const o = orgTotals.get(r.orgId) ?? { total: 0, screened: 0, accepted: 0 };
    o.total += r._count;
    if (!["SUBMITTED", "WITHDRAWN"].includes(r.status)) o.screened += r._count;
    if (["ACCEPTED", "VISA_PROCESSING", "COMPLETED"].includes(r.status)) o.accepted += r._count;
    orgTotals.set(r.orgId, o);
  }
  const topIds = [...orgTotals].sort((a, b) => b[1].total - a[1].total).slice(0, 10).map(([id]) => id);
  const orgRows = await db.organization.findMany({ where: { id: { in: topIds } }, select: { id: true, type: true, nameKo: true, nameVi: true, nameEn: true } });
  const orgById = new Map(orgRows.map((o) => [o.id, o]));

  return (
    <div className="space-y-8">
      <nav className="flex flex-wrap gap-2 text-sm">
        {(Object.keys(PERIODS) as (keyof typeof PERIODS)[]).map((p) => (
          <a key={p} href={`/${lang}/admin/stats?p=${p}`} className={`rounded-full px-3 py-1 ${p === key ? "bg-brand-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}>
            {t.periods[p]}
          </a>
        ))}
      </nav>

      <section className="space-y-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold">{x.title}</h2>
          <a href={`/api/admin/stats?days=${span}`} download className="text-sm font-medium text-brand-700 hover:underline">
            {x.csv}
          </a>
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-5">
            <DailyBars title={x.visits} points={traffic.daily.map((d) => ({ day: d.day, n: d.visits }))} labels={x.chart} />
          </Card>
          <Card className="p-5">
            <DailyBars title={x.signups} points={traffic.daily.map((d) => ({ day: d.day, n: d.signups }))} labels={x.chart} />
          </Card>
          <Card className="space-y-4 p-5">
            <h3 className="font-semibold">{x.funnelTitle}</h3>
            <Bars rows={(["visits", "signups", "cvs", "applied", "interviewed", "hired"] as const).map((k) => ({ label: x.funnel[k], value: traffic.funnel[k] }))} total={Math.max(1, ...Object.values(traffic.funnel))} />
            <p className="text-xs text-slate-500">{x.funnelNote}</p>
          </Card>
          <Card className="space-y-4 p-5">
            <h3 className="font-semibold">{x.sources}</h3>
            {traffic.sources.length === 0 ? <p className="text-sm text-slate-500">{x.none}</p> : <Bars rows={traffic.sources.slice(0, 8).map((s) => ({ label: (x.sourceNames as Record<string, string>)[s.name] ?? s.name, value: s.n }))} total={traffic.sources[0].n} />}
            <p className="text-xs text-slate-500">
              {x.newOrgs} {traffic.orgs} · {x.inquiries} {traffic.inquiries} · {x.blockedSignups} {traffic.blocked}
            </p>
          </Card>
        </div>
        <p className="text-xs text-slate-500">{x.privacy}</p>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t.newUsers} value={nf(users, lang)} sub={`${t.newCandidates} ${nf(candidates, lang)}`} />
        <Stat label={t.applications} value={nf(appTotal, lang)} sub={`${t.viaAgency} ${nf(proxyApps, lang)}`} />
        <Stat label={t.consultations} value={nf(engsByStatus.reduce((a, r) => a + r._count, 0), lang)} sub={`${e.engStatus.CONTRACTED} ${nf(count(engsByStatus, "CONTRACTED", "IN_PROGRESS", "COMPLETED"), lang)}`} />
        <Stat label={t.recToApply} value={pct(appliedPairs, recommended.length)} sub={`${nf(appliedPairs, lang)} / ${nf(recommended.length, lang)}`} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-4 p-5">
          <h2 className="font-semibold">{t.funnel}</h2>
          <Bars rows={funnel} total={funnel[0].value} />
          <p className="text-xs text-slate-500">
            {e.appStatus.REJECTED} {count(appsByStatus, "REJECTED")} · {e.appStatus.WITHDRAWN} {count(appsByStatus, "WITHDRAWN")} · {e.appStatus.VISA_DENIED} {count(appsByStatus, "VISA_DENIED")}
          </p>
        </Card>

        <Card className="space-y-4 p-5">
          <h2 className="font-semibold">{t.matching}</h2>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <Mini label={t.matches} value={nf(matchTotal, lang)} />
            <Mini label={t.aiShare} value={pct(matchAi, matchTotal)} />
            <Mini label={t.feedbackUp} value={pct(up, up + down)} sub={`👍 ${up} · 👎 ${down}`} />
            <Mini label={t.guardDrop} value={pct(guardDropped, guardChecked)} sub={`${guardDropped} / ${guardChecked}`} />
            <Mini label={t.chats} value={nf(conversations, lang)} sub={`${t.escalated} ${escalated}`} />
            <Mini label={t.messages} value={nf(messages, lang)} sub={`${t.notifications} ${notifs} · ${t.emailed} ${emailed}`} />
          </div>
        </Card>
      </div>

      <Card className="overflow-x-auto p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">{t.aiRuns}</h2>
          <p className="text-xs text-slate-500">
            {t.success} {pct(runOk, runTotal)} · {t.tokens} {nf(tokens, lang)}
          </p>
        </div>
        <table className="mt-3 w-full min-w-[560px] text-sm">
          <thead className="text-left text-xs text-slate-500">
            <tr>
              <th className="py-2 font-medium">{t.kind}</th>
              {statuses.map((s) => (
                <th key={s} className="py-2 text-right font-medium">
                  {s}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {kinds.length === 0 && (
              <tr>
                <td colSpan={6} className="py-4 text-center text-slate-500">
                  —
                </td>
              </tr>
            )}
            {kinds.map((k) => (
              <tr key={k}>
                <td className="py-2 font-mono text-xs">{k}</td>
                {statuses.map((s) => (
                  <td key={s} className={`py-2 text-right tabular-nums ${s !== "OK" && (aiRuns.find((r) => r.kind === k && r.status === s)?._count ?? 0) > 0 ? "text-amber-700" : ""}`}>
                    {aiRuns.find((r) => r.kind === k && r.status === s)?._count ?? 0}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card className="overflow-x-auto p-5">
          <h2 className="font-semibold">{t.orgPerformance}</h2>
          <table className="mt-3 w-full min-w-[480px] text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-2 font-medium">{t.org}</th>
                <th className="py-2 text-right font-medium">{t.applications}</th>
                <th className="py-2 text-right font-medium">{t.responseRate}</th>
                <th className="py-2 text-right font-medium">{t.acceptRate}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {topIds.map((id) => {
                const o = orgTotals.get(id)!;
                const org = orgById.get(id);
                return (
                  <tr key={id}>
                    <td className="py-2">
                      {org ? orgName(org, lang) : id}
                      <span className="ml-1 text-xs text-slate-400">{org ? dict.roles[org.type as keyof typeof dict.roles]?.label : ""}</span>
                    </td>
                    <td className="py-2 text-right tabular-nums">{o.total}</td>
                    <td className="py-2 text-right tabular-nums">{pct(o.screened, o.total)}</td>
                    <td className="py-2 text-right tabular-nums">{pct(o.accepted, o.total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
        <Card className="p-5">
          <h2 className="font-semibold">{t.orgs}</h2>
          <ul className="mt-3 space-y-1.5 text-sm">
            {["COMPANY", "STUDY_AGENCY", "UNIVERSITY"].map((type) => (
              <li key={type} className="flex justify-between gap-2">
                <span className="text-slate-600">{dict.roles[type as keyof typeof dict.roles]?.label ?? type}</span>
                <span className="tabular-nums">
                  {orgs.filter((o) => o.type === type && o.verifyStatus === "VERIFIED").reduce((a, r) => a + r._count, 0)}
                  <span className="text-xs text-slate-400"> / {orgs.filter((o) => o.type === type).reduce((a, r) => a + r._count, 0)}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">{t.verifiedOfAll}</p>
        </Card>
      </div>
    </div>
  );
}

function Mini({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
      {sub && <p className="text-[11px] text-slate-500">{sub}</p>}
    </div>
  );
}
