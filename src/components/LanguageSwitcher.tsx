"use client";

import Link from "next/link";
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { localeLabels, locales, type Locale } from "@/lib/i18n/config";

const short: Record<Locale, string> = { vi: "VI", ko: "KO", en: "EN" };

function Pills({ current, rest }: { current: Locale; rest: string }) {
  return (
    <div className="flex items-center rounded-full border bg-slate-50 p-0.5" role="group" aria-label="Language">
      {locales.map((l) => (
        <Link
          key={l}
          href={`/${l}${rest}`}
          title={localeLabels[l]}
          aria-current={l === current ? "true" : undefined}
          className={`rounded-full px-1.5 py-1 text-xs font-semibold sm:px-2.5 transition-colors ${
            l === current ? "bg-white text-brand-700 shadow-sm" : "text-slate-500 hover:text-slate-800"
          }`}
        >
          {short[l]}
        </Link>
      ))}
    </div>
  );
}

/** 현재 경로를 유지한 채 언어만 바꾼다 */
function PathAwarePills({ current }: { current: Locale }) {
  const pathname = usePathname();
  return <Pills current={current} rest={pathname.replace(/^\/(vi|ko|en)(?=\/|$)/, "")} />;
}

export function LanguageSwitcher({ current }: { current: Locale }) {
  // 경로를 알 수 없는 사전 렌더링 단계에서는 각 언어의 홈으로 연결되는 같은 모양을 먼저 보여준다
  return (
    <Suspense fallback={<Pills current={current} rest="" />}>
      <PathAwarePills current={current} />
    </Suspense>
  );
}
