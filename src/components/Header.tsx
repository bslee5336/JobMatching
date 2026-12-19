import Link from "next/link";
import type { ReactNode } from "react";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { getCurrentUser } from "@/lib/auth/session";
import { logout } from "@/app/actions/auth";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { Logo, btn } from "./ui";

/** 세션 확인 전에도 그대로 보이는 정적 헤더 틀 */
export function HeaderShell({ lang, children }: { lang: Locale; children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6">
        <Link href={`/${lang}`} aria-label="K-Bridge VN">
          <Logo />
        </Link>
        <nav className="flex items-center gap-1.5 whitespace-nowrap text-sm sm:gap-2">
          <LanguageSwitcher current={lang} />
          {children}
        </nav>
      </div>
    </header>
  );
}

export async function Header({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const user = await getCurrentUser();
  const t = dict.common;

  return (
    <HeaderShell lang={lang}>
      <span className="mx-1 hidden h-5 w-px bg-slate-200 sm:block" />
      {user ? (
        <>
          {user.role === "ADMIN" && (
            <Link href={`/${lang}/admin/orgs`} className={`${btn.base} ${btn.ghost} ${btn.md} max-sm:hidden`}>
              {t.admin}
            </Link>
          )}
          <Link href={`/${lang}/dashboard`} className={`${btn.base} ${btn.ghost} ${btn.md}`}>
            <span className="grid size-6 place-items-center rounded-full bg-brand-100 text-xs font-bold text-brand-700">
              {user.name.slice(0, 1).toUpperCase()}
            </span>
            <span className="hidden sm:inline">{t.dashboard}</span>
          </Link>
          <form action={logout}>
            <input type="hidden" name="lang" value={lang} />
            <button className={`${btn.base} ${btn.secondary} h-9 px-3 text-sm sm:h-10 sm:px-4`}>{t.logout}</button>
          </form>
        </>
      ) : (
        <>
          <Link href={`/${lang}/login`} className={`${btn.base} ${btn.ghost} ${btn.md} max-sm:hidden`}>
            {t.login}
          </Link>
          <Link href={`/${lang}/signup`} className={`${btn.base} ${btn.primary} h-9 px-3 text-sm sm:h-10 sm:px-4`}>
            {t.signup}
          </Link>
        </>
      )}
    </HeaderShell>
  );
}
