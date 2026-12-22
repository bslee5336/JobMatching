import Link from "next/link";
import type { ReactNode } from "react";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { getCurrentUser } from "@/lib/auth/session";
import { getMyOrg } from "@/lib/auth/org";
import { db } from "@/lib/db";
import { logout } from "@/app/actions/auth";
import { adminItems, extraItems, guidePath, navItems, type NavItem } from "@/lib/nav";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { NavMenu } from "./NavMenu";
import { Icon, Logo, btn } from "./ui";

/** 세션 확인 전에도 그대로 보이는 정적 헤더 틀 */
export function HeaderShell({ lang, children }: { lang: Locale; children?: ReactNode }) {
  return (
    <header className="print:hidden sticky top-0 z-40 border-b border-slate-200/70 bg-white/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-1 px-4 sm:gap-4 sm:px-6">
        <Link href={`/${lang}`} aria-label="K-Bridge VN">
          <Logo />
        </Link>
        <nav className="flex items-center gap-1 whitespace-nowrap text-sm sm:gap-2">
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

function MenuLinks({ lang, items }: { lang: Locale; items: NavItem[] }) {
  return items.map((i) => (
    <Link key={i.path} href={`/${lang}${i.path}`} className="rounded-lg px-3 py-2.5 text-sm text-slate-700 hover:bg-slate-50">
      {i.label}
    </Link>
  ));
}

const PANEL = "absolute right-0 z-50 mt-1 grid max-h-[calc(100dvh-5rem)] gap-0.5 overflow-y-auto rounded-xl border bg-white p-1.5 whitespace-normal shadow-lg";

export async function Header({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const user = await getCurrentUser();
  const t = dict.common;
  const n = dict.nav;
  const [org, unread] = user
    ? await Promise.all([user.role === "ORG_MEMBER" ? getMyOrg(user.id) : null, db.notification.count({ where: { userId: user.id, readAt: null } })])
    : [null, 0];

  const items = navItems(user?.role, org?.type, dict);
  const isAdmin = user?.role === "ADMIN";

  return (
    <HeaderShell lang={lang}>
      {items
        .filter((i) => !i.wide)
        .map((i) => (
          <NavLink key={i.path} href={`/${lang}${i.path}`}>
            {i.label}
          </NavLink>
        ))}
      <span className="mx-1 hidden h-5 w-px bg-slate-200 lg:block" />
      {isAdmin && <NavLink href={`/${lang}/admin/orgs`}>{dict.admin.orgReviewTitle}</NavLink>}
      {user ? (
        <>
          <Link href={`/${lang}/notifications`} aria-label={n.notifications} title={n.notifications} className={`${btn.base} ${btn.ghost} relative size-9 p-0`}>
            <Icon name="bell" className="size-5" />
            {unread > 0 && (
              <span className="absolute -top-0.5 -right-0.5 grid min-w-4 place-items-center rounded-full bg-accent-500 px-1 text-[10px] leading-4 font-bold text-white">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </Link>
          <Link href={`/${lang}/dashboard`} className={`${btn.base} ${btn.ghost} ${btn.md} max-sm:hidden`}>
            <span className="grid size-6 place-items-center rounded-full bg-brand-100 text-xs font-bold text-brand-700">{user.name.slice(0, 1).toUpperCase()}</span>
            {t.dashboard}
          </Link>
        </>
      ) : (
        <>
          <Link href={`/${lang}/login`} className={`${btn.base} ${btn.ghost} ${btn.md} max-sm:hidden`}>
            {t.login}
          </Link>
          <Link href={`/${lang}/signup`} className={`${btn.base} ${btn.primary} h-9 px-2.5 text-sm max-[389px]:hidden sm:h-10 sm:px-4`}>
            {t.signup}
          </Link>
        </>
      )}
      {/* 모든 메뉴: 헤더에 바로 보이지 않는 것까지 */}
      <NavMenu
        label={n.menu}
        className="relative"
        panelClassName={`${PANEL} w-64`}
        trigger={
          <span className={`${btn.base} ${btn.secondary} size-9 p-0 sm:size-10`}>
            <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </span>
        }
      >
        {user && <MenuLinks lang={lang} items={[{ path: "/dashboard", label: t.dashboard }]} />}
        <MenuLinks lang={lang} items={[...items, ...extraItems(user?.role, dict), ...(isAdmin ? adminItems(dict) : [])]} />
        <MenuLinks lang={lang} items={[{ path: guidePath(org?.type), label: dict.feedback.guide }, { path: "/feedback", label: dict.feedback.title }]} />
        <hr className="my-1" />
        {user ? (
          <>
            <MenuLinks lang={lang} items={[{ path: "/account", label: dict.account.title }]} />
            <form action={logout} className="p-1">
              <input type="hidden" name="lang" value={lang} />
              <button className={`${btn.base} ${btn.secondary} ${btn.md} w-full`}>{t.logout}</button>
            </form>
          </>
        ) : (
          <MenuLinks lang={lang} items={[{ path: "/login", label: t.login }, { path: "/signup", label: t.signup }]} />
        )}
      </NavMenu>
    </HeaderShell>
  );
}
