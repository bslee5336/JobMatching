import Link from "next/link";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { RuleResult, Verdict } from "@/lib/domain/eligibility";
import { fill } from "@/lib/format";
import { Pill, statusTone } from "./Pill";
import { Icon, btn } from "./ui";

/** 규칙 결과의 코드 값을 사람이 읽는 문구로 바꾼다 */
export function describeRule(r: Pick<RuleResult, "code" | "params">, dict: Dictionary) {
  const e = dict.enums;
  const map = (v: string | number, table: Record<string, string>) =>
    String(v)
      .split(",")
      .map((s) => table[s.trim()] ?? s.trim())
      .join(", ");
  const params = { ...r.params };
  if (r.code === "MIN_EDU") params.required = map(params.required, e.edu);
  if (r.code === "LEVEL_MATCH") params.required = map(params.required, e.studyLevel);
  if (r.code === "CONSULT_LANG") params.required = map(params.required, e.locale);
  if (r.code === "WORK_COUNTRY") params.required = map(params.required, dict.countries as Record<string, string>);
  return fill(dict.elig.rules[r.code], params);
}

export function VerdictBadge({ status, dict }: { status: Verdict["status"]; dict: Dictionary }) {
  return <Pill tone={statusTone(status)}>{dict.elig.status[status]}</Pill>;
}

export function EligibilityPanel({ verdict, dict, lang, compact = false }: { verdict: Verdict; dict: Dictionary; lang: Locale; compact?: boolean }) {
  const t = dict.elig;
  const hasGaps = verdict.results.some((r) => r.passed !== true);
  return (
    <div className="space-y-4">
      {!compact && (
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">{t.title}</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">{t.subtitle}</p>
          </div>
          <VerdictBadge status={verdict.status} dict={dict} />
        </div>
      )}
      <ul className="space-y-2">
        {verdict.results.map((r) => {
          const icon = r.passed === true ? "check" : r.passed === false ? "x" : "clock";
          const color =
            r.passed === true ? "bg-emerald-50 text-emerald-600" : r.passed === false && r.severity === "HARD" ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-600";
          return (
            <li key={r.code} className="flex items-start gap-3 text-sm">
              <span className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${color}`}>
                <Icon name={icon} className="size-3.5" />
              </span>
              <span className="flex-1 leading-relaxed text-slate-700">
                {describeRule(r, dict)}
                {r.passed === null && <span className="block text-xs text-slate-500">{t.unknown}</span>}
              </span>
              <span className={`text-[11px] font-medium ${r.severity === "HARD" ? "text-slate-700" : "text-slate-400"}`}>
                {r.severity === "HARD" ? t.hard : t.soft}
              </span>
            </li>
          );
        })}
      </ul>
      {!compact && hasGaps && (
        <Link href={`/${lang}/profile`} className={`${btn.base} ${btn.secondary} ${btn.md} w-full`}>
          {t.fixProfile}
          <Icon name="arrow" className="size-4" />
        </Link>
      )}
    </div>
  );
}
