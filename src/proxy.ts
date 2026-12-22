import { NextResponse, type NextRequest } from "next/server";
import { match } from "@formatjs/intl-localematcher";
import Negotiator from "negotiator";
import { defaultLocale, locales } from "@/lib/i18n/config";

const LOCALE_COOKIE = "locale";
const SESSION_COOKIE = "kb_session";
const PROTECTED = ["dashboard", "admin", "profile", "my", "org", "matches", "chat", "notifications", "messages", "saved", "study-path", "account", "level-test", "cv"];

function preferredLocale(request: NextRequest): string {
  const fromCookie = request.cookies.get(LOCALE_COOKIE)?.value;
  if (fromCookie && (locales as readonly string[]).includes(fromCookie)) return fromCookie;
  const headers = { "accept-language": request.headers.get("accept-language") ?? "" };
  const languages = new Negotiator({ headers }).languages();
  try {
    return match(languages, locales as unknown as string[], defaultLocale);
  } catch {
    return defaultLocale;
  }
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const pathLocale = locales.find((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`));
  if (pathLocale) {
    // 빠른 경로: 세션 쿠키가 없으면 보호 페이지에서 바로 로그인으로 보낸다.
    // (실제 세션 검증은 페이지/액션의 guard가 수행)
    const rest = pathname.slice(`/${pathLocale}/`.length); // "/ko/dashboard" → "dashboard"
    const isProtected = PROTECTED.some((p) => rest === p || rest.startsWith(`${p}/`));
    if (isProtected && !request.cookies.has(SESSION_COOKIE)) {
      const url = request.nextUrl.clone();
      url.pathname = `/${pathLocale}/login`;
      url.search = "";
      return NextResponse.redirect(url);
    }
    return;
  }

  const url = request.nextUrl.clone();
  url.pathname = `/${preferredLocale(request)}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next|api|favicon.ico|.*\\..*).*)"],
};
