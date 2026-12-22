import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { listPublicLeads } from "@/lib/leads/public";
import { date } from "@/lib/format";
import { Fact } from "./OpportunityCards";
import { Card } from "./ui";

/** 운영자가 승인한 외부 공고: 플랫폼 지원 없이 원문으로 보낸다 */
export function ExternalJobs({ jobs, lang, dict }: { jobs: Awaited<ReturnType<typeof listPublicLeads>>; lang: Locale; dict: Dictionary }) {
  const t = dict.leads;
  return (
    <section className="space-y-4 border-t pt-8">
      <div className="max-w-3xl">
        <h2 className="text-lg font-bold text-slate-900">{t.publicTitle}</h2>
        <p className="mt-1 text-sm leading-relaxed text-slate-600">{t.publicHint}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {jobs.map((j) => (
          <Card key={j.id} className="flex flex-col gap-3 p-5">
            <div>
              <h3 className="font-semibold break-words text-slate-900">{j.title}</h3>
              {j.orgName && <p className="mt-0.5 text-sm text-slate-500">{j.orgName}</p>}
            </div>
            <div className="flex flex-col gap-1.5">
              {j.region && <Fact icon="globe">{j.region}</Fact>}
              {j.data.salaryText && <Fact icon="sparkles">{j.data.salaryText}</Fact>}
              <Fact icon="clock">{j.closesAt ? `${t.closes} ${date(j.closesAt, lang)}` : t.noDeadline}</Fact>
            </div>
            <div className="mt-auto flex items-center justify-between gap-3 pt-1 text-sm">
              <span className="text-xs text-slate-500">{t.publicSource}</span>
              <a href={j.url!} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold text-brand-700 hover:underline">
                {t.original}
              </a>
            </div>
          </Card>
        ))}
      </div>
    </section>
  );
}
