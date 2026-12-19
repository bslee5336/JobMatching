"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { localeLabels, locales, type Locale } from "@/lib/i18n/config";

const short: Record<Locale, string> = { vi: "VI", ko: "KO", en: "EN" };

export function LanguageSwitcher({ current }: { current: Locale }) {
  const pathname = usePathname();
  const rest = pathname.replace(/^\/(vi|ko|en)(?=\/|$)/, "");

  return (
    <div className="flex items-center rounded-full border bg-slate-50 p-0.5" role="group" aria-label="Language">
      {locales.map((l) => (
        <Link
          key={l}
          href={`/${l}${rest}`}
          title={localeLabels[l]}
          aria-current={l === current ? "true" : undefined}
          className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${
            l === current ? "bg-white text-brand-700 shadow-sm" : "text-slate-500 hover:text-slate-800"
          }`}
        >
          {short[l]}
        </Link>
      ))}
    </div>
  );
}
