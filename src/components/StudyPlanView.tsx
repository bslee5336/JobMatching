import Link from "next/link";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { StudyPlan } from "@/lib/domain/pathplan";
import { fill } from "@/lib/format";
import { describeRule, VerdictBadge } from "./EligibilityPanel";
import { Pill } from "./Pill";
import { Card, Icon } from "./ui";

/** AI-08 진학 경로 화면 (학생 본인 · 유학원 상담사 공용) */
export function StudyPlanView({ plan, lang, dict, linkPrograms = true }: { plan: StudyPlan; lang: Locale; dict: Dictionary; linkPrograms?: boolean }) {
  const t = dict.studyPath;
  const prog = (id: string, title: string) =>
    linkPrograms ? (
      <Link href={`/${lang}/opportunities/programs/${id}`} className="font-semibold hover:text-brand-700">
        {title}
      </Link>
    ) : (
      <span className="font-semibold">{title}</span>
    );
  const empty = plan.direct.length + plan.viaLanguage.length + plan.blocked.length === 0;

  return (
    <div className="space-y-8">
      {empty && <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">{t.empty}</p>}

      {plan.direct.length > 0 && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 font-semibold">
            <Icon name="check" className="size-4 text-emerald-600" /> {t.direct}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {plan.direct.map((r) => (
              <Card key={r.program.id} className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  {prog(r.program.id, r.program.title)}
                  <VerdictBadge status={r.status} dict={dict} />
                </div>
                <p className="text-xs text-slate-500">
                  {r.program.orgName} · {dict.enums.studyLevel[r.program.level as keyof typeof dict.enums.studyLevel]}
                  {r.program.intake && ` · ${r.program.intake}`}
                </p>
                {r.steps.length > 0 && (
                  <ul className="list-disc pl-4 text-xs text-amber-800">
                    {r.steps.map((s, i) => (
                      <li key={i}>{describeRule(s, dict)}</li>
                    ))}
                  </ul>
                )}
              </Card>
            ))}
          </div>
        </section>
      )}

      {plan.viaLanguage.length > 0 && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 font-semibold">
            <Icon name="sparkles" className="size-4 text-violet-600" /> {t.viaLanguage}
          </h2>
          {plan.viaLanguage.map((r) => (
            <Card key={r.program.id} className="p-4">
              <ol className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
                <li className="rounded-xl bg-violet-50 p-3 text-sm">
                  <p className="text-xs font-medium text-violet-800">① {t.step1}</p>
                  {r.options.length === 0 ? (
                    <p className="mt-1 text-xs text-slate-600">{t.noLangCourse}</p>
                  ) : (
                    <ul className="mt-1 space-y-1">
                      {r.options.map((o) => (
                        <li key={o.programId} className="text-sm">
                          {o.kind === "PATHWAY" && <Pill tone="violet">{t.package}</Pill>} {prog(o.programId, o.title)}
                          <span className="block text-xs text-slate-500">
                            {o.orgName}
                            {o.kind === "LANG" && o.sameSchool && ` · ${t.sameSchool}`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-2 text-xs text-violet-900">
                    {r.targetTopik
                      ? fill(t.topikGoal, { from: r.currentTopik, to: r.targetTopik }) + (r.estTerms ? ` · ${fill(t.estimate, { terms: r.estTerms, months: r.estMonths ?? 0 })}` : "")
                      : t.ieltsOnly}
                  </p>
                </li>
                <li aria-hidden="true" className="text-center text-slate-400 max-sm:rotate-90">
                  <Icon name="arrow" className="mx-auto size-5" />
                </li>
                <li className="rounded-xl bg-brand-50 p-3 text-sm">
                  <p className="text-xs font-medium text-brand-800">② {t.step2}</p>
                  <p className="mt-1">{prog(r.program.id, r.program.title)}</p>
                  <p className="text-xs text-slate-500">
                    {r.program.orgName} · {dict.enums.studyLevel[r.program.level as keyof typeof dict.enums.studyLevel]}
                    {r.program.intake && ` · ${r.program.intake}`}
                  </p>
                  {r.steps.length > 0 && (
                    <ul className="mt-1 list-disc pl-4 text-xs text-amber-800">
                      {r.steps.map((s, i) => (
                        <li key={i}>{describeRule(s, dict)}</li>
                      ))}
                    </ul>
                  )}
                </li>
              </ol>
            </Card>
          ))}
          <p className="text-xs text-slate-500">{t.estimateNote}</p>
        </section>
      )}

      {plan.blocked.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold text-slate-700">{t.blocked}</h2>
          <Card className="divide-y text-sm">
            {plan.blocked.map((r) => (
              <div key={r.program.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <span>
                  {prog(r.program.id, r.program.title)} <span className="text-xs text-slate-500">· {r.program.orgName}</span>
                </span>
                <span className="text-xs text-red-700">{r.steps.map((s) => describeRule(s, dict)).join(" · ")}</span>
              </div>
            ))}
          </Card>
        </section>
      )}
    </div>
  );
}
