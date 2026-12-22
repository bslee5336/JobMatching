import Link from "next/link";
import type { ReactNode } from "react";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { getCurrentUser } from "@/lib/auth/session";
import { getMyOrg } from "@/lib/auth/org";
import { db } from "@/lib/db";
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
        <nav className="flex items-center gap-1 whitespace-nowrap text-sm sm:gap-2">
          <LanguageSwitcher current={lang} />
          {children}
        </nav>
      </div>
    </header>
  );
}

/** wide: 화면이 넓을 때(xl)만 보이는 보조 메뉴 */
function NavLink({ href, children, wide = false }: { href: string; children: ReactNode; wide?: boolean }) {
  return (
    <Link href={href} className={`${btn.base} ${btn.ghost} ${btn.md} ${wide ? "max-xl:hidden" : "max-lg:hidden"}`}>
      {children}
    </Link>
  );
}

export async function Header({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const user = await getCurrentUser();
  const t = dict.common;
  const n = dict.nav;
  const [org, unread] = user
    ? await Promise.all([user.role === "ORG_MEMBER" ? getMyOrg(user.id) : null, db.notification.count({ where: { userId: user.id, readAt: null } })])
    : [null, 0];

  return (
    <HeaderShell lang={lang}>
      {(!user || user.role === "CANDIDATE") && <NavLink href={`/${lang}/opportunities`}>{n.opportunities}</NavLink>}
      {user?.role === "CANDIDATE" && <NavLink href={`/${lang}/matches`}>{n.matches}</NavLink>}
      {user?.role === "CANDIDATE" && <NavLink href={`/${lang}/chat`}>{n.chat}</NavLink>}
      {user?.role === "CANDIDATE" && (
        <NavLink href={`/${lang}/study-path`} wide>
          {n.studyPath}
        </NavLink>
      )}
      {user?.role === "CANDIDATE" && <NavLink href={`/${lang}/my/applications`}>{n.myApplications}</NavLink>}
      {user?.role === "CANDIDATE" && (
        <NavLink href={`/${lang}/saved`} wide>
          {n.saved}
        </NavLink>
      )}
      {user?.role === "ORG_MEMBER" && org?.type === "LABOR_AGENT" && <NavLink href={`/${lang}/org/workers`}>{n.workers}</NavLink>}
      {user?.role === "ORG_MEMBER" && org?.type !== "LABOR_AGENT" && (
        <>
          <NavLink href={`/${lang}/org/opportunities`}>{n.orgOpportunities}</NavLink>
          <NavLink href={`/${lang}/org/applications`}>{n.orgApplications}</NavLink>
          {(org?.type === "COMPANY" || org?.type === "UNIVERSITY") && (
            <NavLink href={`/${lang}/org/candidates`} wide>
              {n.candidates}
            </NavLink>
          )}
          {org?.type === "UNIVERSITY" && (
            <NavLink href={`/${lang}/org/pathways`} wide>
              {n.pathways}
            </NavLink>
          )}
          {org?.type === "STUDY_AGENCY" && <NavLink href={`/${lang}/org/students`}>{n.students}</NavLink>}
          {(org?.type === "STUDY_AGENCY" || org?.type === "UNIVERSITY") && (
            <NavLink href={`/${lang}/org/partners`} wide>
              {n.partners}
            </NavLink>
          )}
          <NavLink href={`/${lang}/org/assistant`} wide>
            {n.assistant}
          </NavLink>
          <NavLink href={`/${lang}/org/team`} wide>
            {n.team}
          </NavLink>
        </>
      )}
      {user && user.role !== "ADMIN" && (
        <NavLink href={`/${lang}/messages`} wide>
          {n.messages}
        </NavLink>
      )}
      <span className="mx-1 hidden h-5 w-px bg-slate-200 sm:block" />
      {user ? (
        <>
          {user.role === "ADMIN" && (
            <>
              <Link href={`/${lang}/admin/orgs`} className={`${btn.base} ${btn.ghost} ${btn.md} max-sm:hidden`}>
                {t.admin}
              </Link>
              <details className="relative max-sm:hidden">
                <summary className={`${btn.base} ${btn.ghost} ${btn.md} cursor-pointer list-none`}>
                  {n.adminMenu}
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </summary>
                <div className="absolute right-0 z-50 mt-1 grid w-56 gap-0.5 rounded-xl border bg-white p-1.5 shadow-lg">
                  {(
                    [
                      ["leads", n.leads],
                      ["leads/sources", n.leadSources],
                      ["reports", n.reports],
                      ["moderation", n.moderation],
                      ["documents", n.documents],
                      ["guardians", n.guardians],
                      ["accounts", n.accounts],
                      ["rules", n.rules],
                      ["ai", n.aiAdmin],
                      ["knowledge", n.knowledge],
                      ["conversations", n.conversations],
                      ["billing", n.billing],
                      ["stats", n.stats],
                      ["system", n.system],
                    ] as const
                  ).map(([path, label]) => (
                    <Link key={path} href={`/${lang}/admin/${path}`} className="rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
                      {label}
                    </Link>
                  ))}
                </div>
              </details>
            </>
          )}
          <Link href={`/${lang}/notifications`} aria-label={n.notifications} title={n.notifications} className={`${btn.base} ${btn.ghost} relative size-9 p-0`}>
            <Icon name="bell" className="size-5" />
            {unread > 0 && (
              <span className="absolute -top-0.5 -right-0.5 grid min-w-4 place-items-center rounded-full bg-accent-500 px-1 text-[10px] leading-4 font-bold text-white">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </Link>
          <Link href={`/${lang}/dashboard`} className={`${btn.base} ${btn.ghost} h-10 px-1 text-sm sm:px-4`}>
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
