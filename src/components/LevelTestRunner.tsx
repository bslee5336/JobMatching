"use client";

import { useEffect, useRef, useState } from "react";
import { submitLevelTest } from "@/app/actions/levelTest";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { btn } from "./ui";

export type Question = { id: string; passage?: string; prompt: string; options: string[] };

/** 문제 화면. 남은 시간이 0이 되면 푼 데까지 자동으로 제출한다 (JS가 없어도 제출은 된다) */
export function LevelTestRunner({ testId, lang, remainingMs, questions, dict }: { testId: string; lang: string; remainingMs: number; questions: Question[]; dict: Dictionary }) {
  const t = dict.levelTest;
  const form = useRef<HTMLFormElement>(null);
  const [left, setLeft] = useState(Math.ceil(remainingMs / 1000));
  const [answered, setAnswered] = useState(0);

  useEffect(() => {
    // 기기 시계가 틀려도 맞도록 서버가 준 남은 시간에서 센다
    const end = performance.now() + remainingMs;
    let sent = false;
    const timer = setInterval(() => {
      const s = Math.max(0, Math.ceil((end - performance.now()) / 1000));
      setLeft(s);
      if (s === 0 && !sent) {
        sent = true;
        form.current?.requestSubmit();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [remainingMs]);

  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  return (
    <form ref={form} action={submitLevelTest} onChange={(e) => setAnswered(new Set([...new FormData(e.currentTarget).keys()].filter((k) => k.startsWith("q-"))).size)} className="space-y-5">
      <input type="hidden" name="id" value={testId} />
      <input type="hidden" name="lang" value={lang} />
      <div className="sticky top-16 z-20 flex items-center justify-between rounded-xl border bg-white/95 px-4 py-3 text-sm shadow-card backdrop-blur">
        <span>{fill(t.answered, { n: answered, total: questions.length })}</span>
        <span role="timer" className={`font-mono text-base font-bold ${left < 120 ? "text-red-600" : "text-slate-900"}`}>
          {mm}:{ss}
        </span>
      </div>
      {questions.map((q, i) => (
        <fieldset key={q.id} className="rounded-2xl border bg-white p-5 shadow-card" lang="ko">
          <legend className="sr-only">{i + 1}</legend>
          {q.passage && <p className="mb-3 rounded-xl bg-slate-50 p-4 text-sm leading-7 whitespace-pre-line text-slate-800">{q.passage}</p>}
          <p className="font-medium whitespace-pre-line text-slate-900">
            {i + 1}. {q.prompt}
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {q.options.map((o, pos) => (
              <label key={pos} className="flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-sm has-checked:border-brand-500 has-checked:bg-brand-50">
                <input type="radio" name={`q-${q.id}`} value={pos} className="mt-0.5 size-4 accent-brand-600" />
                {o}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <button className={`${btn.base} ${btn.primary} ${btn.lg} w-full`}>{t.submit}</button>
    </form>
  );
}
