import { addNote, deleteNote, saveEvaluation } from "@/app/actions/hiring";
import { CRITERIA, RECOMMENDATIONS, evaluationSummary, type EvalRow } from "@/lib/domain/hiring";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { dateTime, fill } from "@/lib/format";
import { Pill } from "./Pill";
import { btn } from "./ui";

type Note = { id: string; body: string; createdAt: Date; authorId: string; author: { name: string } };
type Evaluation = EvalRow & { authorId: string; author: { name: string } };

const recTone = { YES: "emerald", HOLD: "amber", NO: "red" } as const;

/** 기관 내부 메모와 평가 (CO-05, SA-04). 후보자 화면에는 나오지 않는다 */
export function InternalPanel({ kind, id, notes, evaluations, userId, isOwner, lang, dict }: { kind: "app" | "eng"; id: string; notes: Note[]; evaluations?: Evaluation[]; userId: string; isOwner: boolean; lang: Locale; dict: Dictionary }) {
  const t = dict.hiring;
  const sum = evaluations ? evaluationSummary(evaluations) : null;
  const mine = evaluations?.find((e) => e.authorId === userId);
  return (
    <details className="rounded-xl border border-slate-200 p-3 text-sm">
      <summary className="cursor-pointer text-xs font-medium text-slate-700">
        {t.internal}
        <span className="ml-2 font-normal text-slate-500">
          {fill(t.noteCount, { n: notes.length })}
          {sum && ` · ${fill(t.avgScore, { avg: sum.avg, n: sum.count })}`}
        </span>
      </summary>
      <div className="mt-3 space-y-4">
        <p className="text-xs text-slate-500">{t.internalHelp}</p>
        {evaluations && (
          <section className="space-y-3">
            {evaluations.length > 0 && (
              <ul className="space-y-1.5">
                {evaluations.map((e) => (
                  <li key={e.authorId} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                    <strong className="text-slate-800">{e.author.name}</strong>
                    {CRITERIA.map((c) => (
                      <span key={c}>
                        {t.criteria[c]} {e[c]}
                      </span>
                    ))}
                    <Pill tone={recTone[e.recommendation as keyof typeof recTone]}>{t.recommend[e.recommendation as keyof typeof t.recommend]}</Pill>
                  </li>
                ))}
              </ul>
            )}
            <form action={saveEvaluation} className="flex flex-wrap items-end gap-3 rounded-lg bg-slate-50 p-3">
              <input type="hidden" name="id" value={id} />
              {CRITERIA.map((c) => (
                <label key={c} className="space-y-1 text-xs text-slate-600">
                  <span className="block">{t.criteria[c]}</span>
                  <select name={c} required defaultValue={mine?.[c] ?? ""} className="h-9 rounded-lg border bg-white px-2">
                    <option value="" disabled>
                      —
                    </option>
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <label className="space-y-1 text-xs text-slate-600">
                <span className="block">{t.opinion}</span>
                <select name="recommendation" required defaultValue={mine?.recommendation ?? "HOLD"} className="h-9 rounded-lg border bg-white px-2">
                  {RECOMMENDATIONS.map((r) => (
                    <option key={r} value={r}>
                      {t.recommend[r]}
                    </option>
                  ))}
                </select>
              </label>
              <button className={`${btn.base} ${btn.secondary} h-9 px-3 text-xs`}>{mine ? t.updateEval : t.saveEval}</button>
            </form>
          </section>
        )}
        <section className="space-y-2">
          {notes.map((n) => (
            <div key={n.id} className="rounded-lg bg-amber-50/70 p-2.5">
              <p className="whitespace-pre-line text-slate-800">{n.body}</p>
              <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                <span>
                  {n.author.name} · {dateTime(n.createdAt, lang)}
                </span>
                {(isOwner || n.authorId === userId) && (
                  <form action={deleteNote}>
                    <input type="hidden" name="id" value={n.id} />
                    <button className="text-red-600 hover:underline">{dict.profile.remove}</button>
                  </form>
                )}
              </div>
            </div>
          ))}
          <form action={addNote} className="flex gap-2">
            <input type="hidden" name="kind" value={kind} />
            <input type="hidden" name="id" value={id} />
            <textarea name="body" required maxLength={1000} rows={2} placeholder={t.notePh} aria-label={t.notePh} className="min-w-0 flex-1 rounded-lg border bg-white px-3 py-2 text-sm" />
            <button className={`${btn.base} ${btn.secondary} h-9 px-3 text-xs`}>{t.addNote}</button>
          </form>
        </section>
      </div>
    </details>
  );
}
