import type { ReactNode } from "react";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Reason, StoredGap } from "@/lib/matching/features";
import { matchFeedback, setAiConsent } from "@/app/actions/matching";
import { describeRule } from "./EligibilityPanel";
import { Pill } from "./Pill";
import { Card, Icon, btn } from "./ui";

export function ScoreRing({ score, label }: { score: number; label: string }) {
  const tone = score >= 75 ? "text-emerald-600" : score >= 55 ? "text-brand-600" : "text-amber-600";
  const deg = Math.round((score / 100) * 360);
  return (
    <div className="flex shrink-0 flex-col items-center gap-1" aria-label={`${label} ${score}`}>
      <div className="grid size-14 place-items-center rounded-full" style={{ background: `conic-gradient(currentColor ${deg}deg, #e2e8f0 0)` }}>
        <div className={`grid size-11 place-items-center rounded-full bg-white text-base font-bold ${tone}`}>{score}</div>
      </div>
      <span className="text-[11px] text-slate-500">{label}</span>
    </div>
  );
}

export function SourcePill({ source, dict }: { source: string; dict: Dictionary }) {
  return source === "AI" ? (
    <Pill tone="violet">
      <Icon name="sparkles" className="size-3" />
      {dict.match.sourceAI}
    </Pill>
  ) : (
    <Pill>{dict.match.sourceRules}</Pill>
  );
}

/** 이유 요약(첫 줄)과 "왜 이 추천인가요?" 펼침 */
export function MatchExplain({ reasons, gaps, lang, dict }: { reasons: Reason[]; gaps: StoredGap[]; lang: Locale; dict: Dictionary }) {
  const t = dict.match;
  return (
    <div className="space-y-2">
      {reasons[0] && (
        <p className="flex items-start gap-2 text-sm text-slate-700">
          <Icon name="check" className="mt-0.5 size-4 shrink-0 text-emerald-600" />
          {reasons[0][lang]}
        </p>
      )}
      {(reasons.length > 1 || gaps.length > 0) && (
        <details className="group rounded-xl bg-slate-50 px-3 py-2 text-sm">
          <summary className="cursor-pointer select-none font-medium text-brand-700 marker:text-brand-400">{t.why}</summary>
          <div className="mt-2 space-y-3 pb-1">
            {reasons.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-slate-500">{t.reasons}</p>
                <ul className="mt-1 space-y-1">
                  {reasons.map((r, i) => (
                    <li key={i} className="flex items-start gap-2 text-slate-700">
                      <Icon name="check" className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                      {r[lang]}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {gaps.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-slate-500">{t.gaps}</p>
                <ul className="mt-1 space-y-2">
                  {gaps.map((g) => (
                    <li key={g.code} className="flex items-start gap-2 text-slate-700">
                      <Icon name="clock" className="mt-0.5 size-4 shrink-0 text-amber-600" />
                      <span>
                        {describeRule(g, dict)}
                        {g.passed === null && <span className="block text-xs text-slate-500">{dict.elig.unknown}</span>}
                        {g.action && (
                          <span className="mt-0.5 block text-xs text-slate-600">
                            <b className="font-semibold">{t.action}:</b> {g.action[lang]}
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </details>
      )}
    </div>
  );
}

function FeedbackButton({ id, value, icon, label, undo, active }: { id: string; value: number; icon: "thumbUp" | "thumbDown"; label: string; undo: string; active: boolean }) {
  return (
    <form action={matchFeedback}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="value" value={active ? 0 : value} />
      <button
        aria-pressed={active}
        title={active ? undo : label}
        aria-label={active ? undo : label}
        className={`${btn.base} size-8 rounded-lg border ${active ? "border-brand-300 bg-brand-50 text-brand-700" : "bg-white text-slate-500 hover:bg-slate-50"}`}
      >
        <Icon name={icon} className="size-4" />
      </button>
    </form>
  );
}

export function FeedbackButtons({ id, feedback, dict }: { id: string; feedback: number | null; dict: Dictionary }) {
  const t = dict.match;
  return (
    <div className="flex items-center gap-1.5">
      <FeedbackButton id={id} value={1} icon="thumbUp" label={t.helpful} undo={t.undo} active={feedback === 1} />
      <FeedbackButton id={id} value={-1} icon="thumbDown" label={t.notHelpful} undo={t.undo} active={feedback === -1} />
    </div>
  );
}

export function AiConsentCard({ granted, configured, dict, children }: { granted: boolean; configured: boolean; dict: Dictionary; children?: ReactNode }) {
  const t = dict.ai;
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start gap-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-600">
          <Icon name="sparkles" className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{granted ? t.consentGranted : t.consentTitle}</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">{t.consentBody}</p>
          {!configured && <p className="mt-2 text-xs text-amber-700">{t.unavailable}</p>}
          {children}
        </div>
        <form action={setAiConsent}>
          <input type="hidden" name="grant" value={granted ? "0" : "1"} />
          <button className={`${btn.base} ${btn.md} ${granted ? btn.secondary : btn.primary}`}>{granted ? t.revoke : t.grant}</button>
        </form>
      </div>
    </Card>
  );
}
