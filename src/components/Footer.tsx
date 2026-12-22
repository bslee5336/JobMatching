import Link from "next/link";
import { localeLabels, locales, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Suspense } from "react";
import { FeedbackLink } from "./FeedbackLink";
import { Logo } from "./ui";

// 운영사 정보 (www.bzcom.vn 공개 정보 기준)
const COMPANY = {
  site: "https://www.bzcom.vn",
  siteLabel: "www.bzcom.vn",
  phone: "+84 (2432) 004 887",
  phoneHref: "tel:+842432004887",
  email: "bzcomvina@gmail.com",
};

export function Footer({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const f = dict.footer;
  return (
    <footer className="print:hidden border-t bg-white">
      <div className="mx-auto max-w-6xl px-4 py-8 text-sm text-slate-500 sm:px-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:justify-between">
          <div className="space-y-2">
            <Logo />
            <p>{f.tagline}</p>
          </div>

          <address className="space-y-2 not-italic sm:max-w-sm sm:text-right">
            <a href={COMPANY.site} target="_blank" rel="noopener noreferrer" className="inline-block" aria-label={f.company}>
              {/* eslint-disable-next-line @next/next/no-img-element -- 작은 정적 SVG 로고 */}
              <img src="/brand/bzcom.svg" alt="BZCOM" width={133} height={32} className="h-7 w-auto" />
            </a>
            <p className="font-medium text-slate-700">{f.company}</p>
            <p className="leading-relaxed">{f.address}</p>
            <ul className="space-y-1">
              <li>
                <span className="text-slate-400">{f.phoneLabel} </span>
                <a href={COMPANY.phoneHref} className="hover:text-slate-800">{COMPANY.phone}</a>
              </li>
              <li>
                <span className="text-slate-400">{f.emailLabel} </span>
                <a href={`mailto:${COMPANY.email}`} className="hover:text-slate-800">{COMPANY.email}</a>
              </li>
              <li>
                <span className="text-slate-400">{f.websiteLabel} </span>
                <a href={COMPANY.site} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 hover:underline">
                  {COMPANY.siteLabel}
                </a>
              </li>
            </ul>
          </address>
        </div>

        <div className="mt-6 flex flex-col gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-3">
            {locales.map((l) => (
              <Link key={l} href={`/${l}`} className={l === lang ? "font-semibold text-slate-800" : "hover:text-slate-800"}>
                {localeLabels[l]}
              </Link>
            ))}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            <Suspense>
              <FeedbackLink lang={lang} label={dict.feedback.title} />
            </Suspense>
            <Link href={`/${lang}/guide/candidate`} className="hover:text-slate-800">
              {dict.feedback.guide}
            </Link>
            <Link href={`/${lang}/for/company`} className="hover:text-slate-800">
              {dict.recruit.footer}
            </Link>
            <Link href={`/${lang}/terms`} className="hover:text-slate-800">
              {dict.account.terms}
            </Link>
            <Link href={`/${lang}/privacy`} className="font-medium text-slate-700 hover:text-slate-900">
              {dict.account.privacy}
            </Link>
          </div>
          <p className="text-xs">© 2026 {dict.common.appName} · {f.company}</p>
        </div>
      </div>
    </footer>
  );
}
