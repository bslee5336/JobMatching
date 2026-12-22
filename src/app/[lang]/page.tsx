import type { Metadata } from "next";
import { pageMeta } from "@/lib/site";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ORG_PAGES } from "@/lib/domain/orgPages";
import { HomeLatest } from "@/components/HomeLatest";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { Icon, btn, type IconName } from "@/components/ui";

export async function generateMetadata({ params }: PageProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const dict = await getDictionary(lang);
  return pageMeta(lang, "", `${dict.common.appName} — ${dict.common.tagline}`, dict.home.heroBody);
}

export default async function HomePage({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const h = dict.home;

  const paths: { key: keyof typeof h.cards; icon: IconName; tone: string }[] = [
    { key: "job", icon: "briefcase", tone: "bg-brand-50 text-brand-700 ring-brand-100" },
    { key: "agency", icon: "users", tone: "bg-amber-50 text-amber-700 ring-amber-100" },
    { key: "university", icon: "graduation", tone: "bg-rose-50 text-rose-700 ring-rose-100" },
  ];
  const stepIcons: IconName[] = ["user", "sparkles", "plane"];
  const orgs: { key: keyof typeof h.orgPoints; icon: IconName }[] = [
    { key: "COMPANY", icon: "building" },
    { key: "STUDY_AGENCY", icon: "users" },
    { key: "UNIVERSITY", icon: "graduation" },
  ];

  return (
    <>
      {/* ───────── Hero ───────── */}
      <section className="relative overflow-hidden bg-brand-950 text-white">
        <div className="bg-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
        <div className="absolute -top-40 -right-32 size-[520px] rounded-full bg-brand-600/40 blur-3xl" />
        <div className="absolute -bottom-48 -left-24 size-[420px] rounded-full bg-accent-500/20 blur-3xl" />

        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[1.15fr_1fr] lg:py-24">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-brand-100">
              <Icon name="sparkles" className="size-3.5 text-gold-400" />
              {h.eyebrow}
            </span>
            <h1 className="mt-6 text-[2rem] font-extrabold leading-[1.2] tracking-tight sm:whitespace-pre-line sm:text-5xl sm:leading-[1.15]">
              {h.heroTitle}
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-brand-100/90">{h.heroBody}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={`/${lang}/signup`} className={`${btn.base} ${btn.light} ${btn.lg}`}>
                {h.cta}
                <Icon name="arrow" className="size-4" />
              </Link>
              <Link
                href={`/${lang}/signup`}
                className={`${btn.base} ${btn.lg} border border-white/20 text-white hover:bg-white/10`}
              >
                {h.ctaOrg}
              </Link>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-brand-100/90">
              {h.trust.map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <Icon name="check" className="size-4 text-emerald-400" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <MatchPreview h={h} />
        </div>
      </section>

      <Suspense fallback={null}>
        <HomeLatest lang={lang} dict={dict} />
      </Suspense>

      {/* ───────── Paths ───────── */}
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-bold tracking-tight">{h.pathsTitle}</h2>
          <p className="mt-3 text-slate-600">{h.pathsSub}</p>
        </div>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {paths.map(({ key, icon, tone }) => (
            <Link
              key={key}
              href={`/${lang}/signup`}
              className="group rounded-2xl border bg-white p-6 shadow-card transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lg"
            >
              <span className={`grid size-12 place-items-center rounded-xl ring-1 ${tone}`}>
                <Icon name={icon} className="size-6" />
              </span>
              <h3 className="mt-5 text-lg font-semibold">{h.cards[key].title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{h.cards[key].body}</p>
              <span className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-brand-700">
                {h.cta}
                <Icon name="arrow" className="size-4 transition group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* ───────── How it works ───────── */}
      <section className="border-y bg-white">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="text-3xl font-bold tracking-tight">{h.howTitle}</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {h.steps.map((step, i) => (
              <li key={step.title} className="relative">
                <div className="flex items-center gap-3">
                  <span className="grid size-11 place-items-center rounded-full bg-brand-600 text-white shadow-md shadow-brand-600/30">
                    <Icon name={stepIcons[i]} className="size-5" />
                  </span>
                  <span className="text-sm font-bold text-brand-600">0{i + 1}</span>
                  {i < h.steps.length - 1 && (
                    <span className="hidden h-px flex-1 bg-gradient-to-r from-brand-200 to-transparent md:block" />
                  )}
                </div>
                <h3 className="mt-5 text-lg font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ───────── For organizations ───────── */}
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-700 to-brand-950 p-8 text-white sm:p-12">
          <div className="bg-grid absolute inset-0 opacity-60" />
          <div className="relative grid gap-10 lg:grid-cols-2 lg:items-center">
            <div>
              <h2 className="text-3xl font-bold tracking-tight">{h.orgTitle}</h2>
              <p className="mt-3 text-brand-100">{h.orgBody}</p>
              <Link href={`/${lang}/signup`} className={`${btn.base} ${btn.light} ${btn.lg} mt-8`}>
                {h.orgCta}
                <Icon name="arrow" className="size-4" />
              </Link>
            </div>
            <ul className="space-y-3">
              {orgs.map(({ key, icon }) => (
                <li key={key} className="flex items-start gap-4 rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/10">
                    <Icon name={icon} className="size-5" />
                  </span>
                  <div>
                    <Link href={`/${lang}/for/${ORG_PAGES.find((o) => o.key === key)!.slug}`} className="font-semibold hover:underline">
                      {dict.roles[key].label} →
                    </Link>
                    <p className="text-sm text-brand-100">{h.orgPoints[key]}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}

/** 히어로 오른쪽: AI 추천 카드 미리보기 (예시 데이터) */
function MatchPreview({ h }: { h: Dictionary["home"] }) {
  const score = 92;
  return (
    <div className="relative mx-auto w-full max-w-md">
      <div className="absolute -inset-4 -z-10 rounded-[2rem] bg-gradient-to-br from-brand-400/30 to-accent-500/20 blur-2xl" />
      <div className="rounded-3xl bg-white p-6 text-slate-900 shadow-float">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700">
            <Icon name="sparkles" className="size-3.5" />
            {h.preview.label}
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold tracking-wide">
            <span className="rounded bg-accent-500 px-1.5 py-0.5 text-white">VN</span>
            <Icon name="arrow" className="size-3 text-slate-400" />
            <span className="rounded bg-brand-700 px-1.5 py-0.5 text-white">KR</span>
          </span>
        </div>

        <div className="mt-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-lg font-bold">{h.preview.title}</p>
            <p className="mt-1 text-sm text-slate-500">{h.preview.org}</p>
          </div>
          <div className="relative grid size-16 shrink-0 place-items-center">
            <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
              <circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--color-slate-100)" strokeWidth="3.5" />
              <circle
                cx="18"
                cy="18"
                r="15.5"
                fill="none"
                stroke="var(--color-brand-600)"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={`${(score / 100) * 97.4} 97.4`}
              />
            </svg>
            <div className="text-center leading-none">
              <span className="text-lg font-extrabold text-brand-700">{score}</span>
              <span className="block text-[10px] text-slate-400">{h.preview.score}</span>
            </div>
          </div>
        </div>

        <ul className="mt-5 space-y-2.5">
          {h.preview.reasons.map((r) => (
            <li key={r} className="flex items-start gap-2.5 text-sm">
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600">
                <Icon name="check" className="size-3.5" strokeWidth={2.5} />
              </span>
              {r}
            </li>
          ))}
        </ul>

        <div className="mt-5 flex items-start gap-2.5 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <Icon name="sparkles" className="mt-0.5 size-4 shrink-0 text-amber-500" />
          {h.preview.gap}
        </div>
      </div>
    </div>
  );
}
