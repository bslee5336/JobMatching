import Link from "next/link";
import type { ReactNode } from "react";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Verdict } from "@/lib/domain/eligibility";
import type { AnyOpportunity } from "@/lib/opportunities";
import { isFeatured, orgName } from "@/lib/opportunities";
import { OPP_SLUG } from "@/lib/domain/catalog";
import { money, moneyRange } from "@/lib/format";
import { VerdictBadge } from "./EligibilityPanel";
import { DeadlinePill } from "./DeadlinePill";
import { Pill } from "./Pill";
import { Icon, type IconName } from "./ui";

export function Fact({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-slate-600">
      <Icon name={icon} className="size-4 text-slate-400" />
      {children}
    </span>
  );
}

/** 기회 유형별 핵심 정보 한 줄 */
export function OppFacts({ opp, dict, lang }: { opp: AnyOpportunity; dict: Dictionary; lang: Locale }) {
  const t = dict.opp;
  if (opp.type === "JOB") {
    const j = opp.data;
    return (
      <>
        <Fact icon="briefcase">{dict.enums.jobCategory[j.category as keyof typeof dict.enums.jobCategory] ?? j.category}</Fact>
        <Fact icon="globe">
          {t.workIn[j.workCountry as "KR" | "VN"]} · {j.region}
        </Fact>
        <Fact icon="sparkles">
          {moneyRange(j.salaryMin, j.salaryMax, j.currency, lang)}
          {t.perMonth}
        </Fact>
      </>
    );
  }
  if (opp.type === "AGENCY_SERVICE") {
    const s = opp.data;
    return (
      <>
        <Fact icon="graduation">{s.levels.map((l) => dict.enums.studyLevel[l as keyof typeof dict.enums.studyLevel] ?? l).join(", ")}</Fact>
        <Fact icon="globe">{s.online ? t.online : `${t.offlineOnly} · ${s.branches.join(", ")}`}</Fact>
        <Fact icon="clipboard">
          {t.fee} {money(s.feeAmount, s.feeCurrency, lang)}
        </Fact>
      </>
    );
  }
  const p = opp.data;
  return (
    <>
      <Fact icon="graduation">
        {dict.enums.studyLevel[p.level as keyof typeof dict.enums.studyLevel] ?? p.level}
        {p.major ? ` · ${p.major}` : ""}
      </Fact>
      <Fact icon="clock">
        {t.intake} {p.intake}
      </Fact>
      <Fact icon="sparkles">
        {t.tuition} {money(p.tuitionKrwPerSem, "KRW", lang)}
        {t.perSem}
      </Fact>
    </>
  );
}

export function OpportunityCard({
  opp,
  dict,
  lang,
  verdict,
}: {
  opp: AnyOpportunity;
  dict: Dictionary;
  lang: Locale;
  verdict?: Verdict;
}) {
  const href = `/${lang}/opportunities/${OPP_SLUG[opp.type]}/${opp.data.id}`;
  const closesAt = opp.type === "AGENCY_SERVICE" ? null : opp.data.closesAt;
  const visas = opp.type === "JOB" ? opp.data.visaTypes : [];
  return (
    <Link
      href={href}
      className="group flex flex-col rounded-2xl border bg-white p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-float"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-medium text-slate-500">
          {orgName(opp.data.org, lang)} · {opp.data.org.region}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {isFeatured(opp.data.org) && <Pill tone="violet">{dict.billing.featured}</Pill>}
          {verdict && <VerdictBadge status={verdict.status} dict={dict} />}
        </span>
      </div>
      <h3 className="mt-2 line-clamp-2 text-base leading-snug font-semibold text-slate-900 group-hover:text-brand-700">{opp.data.title}</h3>
      <div className="mt-4 flex flex-col gap-1.5">
        <OppFacts opp={opp} dict={dict} lang={lang} />
      </div>
      {(visas.length > 0 || (opp.type === "JOB" && opp.data.housing) || closesAt) && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          <DeadlinePill closesAt={closesAt} dict={dict} lang={lang} />
          {visas.map((v) => (
            <Pill key={v} tone="brand">
              {v}
            </Pill>
          ))}
          {opp.type === "JOB" && opp.data.housing && <Pill tone="emerald">{dict.opp.housing}</Pill>}
        </div>
      )}
    </Link>
  );
}
