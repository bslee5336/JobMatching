import type { ReactNode } from "react";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Icon } from "./ui";

/** 로그인·가입 공통: 왼쪽 브랜드 패널 + 오른쪽 폼 */
export function AuthLayout({
  dict,
  title,
  wide = false,
  children,
}: {
  dict: Dictionary;
  title: string;
  wide?: boolean;
  children: ReactNode;
}) {
  const side = dict.authSide;
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-16">
      <div className="grid overflow-hidden rounded-3xl border bg-white shadow-card lg:grid-cols-[0.9fr_1.1fr]">
        <aside className="relative hidden overflow-hidden bg-brand-950 p-10 text-white lg:block">
          <div className="bg-grid absolute inset-0 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
          <div className="absolute -bottom-24 -right-24 size-80 rounded-full bg-brand-600/50 blur-3xl" />
          <div className="relative">
            <h2 className="whitespace-pre-line text-3xl font-bold leading-snug">{side.title}</h2>
            <ul className="mt-8 space-y-4">
              {side.points.map((p) => (
                <li key={p} className="flex items-start gap-3 text-brand-100">
                  <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-white/10">
                    <Icon name="check" className="size-3.5 text-emerald-300" strokeWidth={2.5} />
                  </span>
                  {p}
                </li>
              ))}
            </ul>
          </div>
        </aside>
        <div className={`mx-auto w-full p-6 sm:p-10 ${wide ? "max-w-2xl" : "max-w-md"}`}>
          <h1 className="mb-8 text-2xl font-bold tracking-tight">{title}</h1>
          {children}
        </div>
      </div>
    </div>
  );
}
