import Link from "next/link";
import type { ReactNode } from "react";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { getCurrentUser } from "@/lib/auth/session";
import { logout } from "@/app/actions/auth";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { Icon, Logo, btn } from "./ui";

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

function NavLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={`${btn.base} ${btn.ghost} ${btn.md} max-lg:hidden`}>
      {children}
    </Link>
  );
}

export async function Header({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const user = await getCurrentUser();
  const t = dict.common;
  const n = dict.nav;

  return (
    <HeaderShell lang={lang}>
      {(!user || user.role === "CANDIDATE") && <NavLink href={`/${lang}/opportunities`}>{n.opportunities}</NavLink>}
      {user?.role === "CANDIDATE" && <NavLink href={`/${lang}/matches`}>{n.matches}</NavLink>}
      {user?.role === "CANDIDATE" && <NavLink href={`/${lang}/chat`}>{n.chat}</NavLink>}
      {user?.role === "CANDIDATE" && <NavLink href={`/${lang}/my/applications`}>{n.myApplications}</NavLink>}
      {user?.role === "ORG_MEMBER" && (
        <>
          <NavLink href={`/${lang}/org/opportunities`}>{n.orgOpportunities}</NavLink>
          <NavLink href={`/${lang}/org/applications`}>{n.orgApplications}</NavLink>
        </>
      )}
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
            <button aria-label={t.logout} title={t.logout} className={`${btn.base} ${btn.secondary} size-9 p-0 text-sm sm:h-10 sm:w-auto sm:px-4`}>
              <Icon name="logout" className="size-4 sm:hidden" />
              <span className="max-sm:hidden">{t.logout}</span>
            </button>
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
