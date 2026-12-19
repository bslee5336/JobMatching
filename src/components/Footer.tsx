import Link from "next/link";
import { localeLabels, locales, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Logo } from "./ui";

export function Footer({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  return (
    <footer className="border-t bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="space-y-2">
          <Logo />
          <p>{dict.footer.tagline}</p>
        </div>
        <div className="flex flex-col gap-2 sm:items-end">
          <div className="flex gap-3">
            {locales.map((l) => (
              <Link key={l} href={`/${l}`} className={l === lang ? "font-semibold text-slate-800" : "hover:text-slate-800"}>
                {localeLabels[l]}
              </Link>
            ))}
          </div>
          <p className="text-xs">© 2026 {dict.common.appName}</p>
        </div>
      </div>
    </footer>
  );
}
