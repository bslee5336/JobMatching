import Link from "next/link";
import { hideGuide } from "@/app/actions/guide";
import { nextStep, type GuideStep } from "@/lib/domain/guide";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { Card, Icon, btn } from "./ui";

/** 첫 이용 안내 카드 (대시보드 맨 위). 다 하면 저절로 사라지고, 언제든 닫을 수 있다 */
export function Guide({ steps, lang, dict }: { steps: GuideStep[]; lang: Locale; dict: Dictionary }) {
  const now = nextStep(steps);
  if (!now) return null;
  const t = dict.guide;
  const done = steps.filter((s) => s.done).length;
  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">{t.title}</h2>
          <p className="mt-1 text-sm text-slate-500">{fill(t.progress, { n: done, total: steps.length })}</p>
        </div>
        <form action={hideGuide}>
          <button className="text-xs text-slate-500 hover:underline">{t.hide}</button>
        </form>
      </div>
      <ol className="mt-4 space-y-2">
        {steps.map((s, i) => (
          <li key={s.key} className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border p-4 ${s === now ? "border-brand-200 bg-brand-50/50" : ""}`}>
            <span className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold ${s.done ? "bg-emerald-100 text-emerald-700" : s === now ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-500"}`}>
              {s.done ? <Icon name="check" className="size-4" /> : i + 1}
            </span>
            <span className="min-w-0 flex-1 basis-40">
              <span className={`block font-medium ${s.done ? "text-slate-500" : ""}`}>{t.steps[s.key].title}</span>
              {s === now && <span className="mt-0.5 block text-sm text-slate-600">{t.steps[s.key].body}</span>}
            </span>
            {s === now && (
              <Link href={`/${lang}${s.path}`} className={`${btn.base} ${btn.primary} h-9 px-4 text-sm`}>
                {t.go}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </Card>
  );
}
