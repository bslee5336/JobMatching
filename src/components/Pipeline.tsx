import { isTerminal } from "@/lib/domain/workflow";

/** 단계 진행 막대. 거절·취소 같은 종료 상태면 붉게 표시. */
export function Pipeline({ steps, current, labels }: { steps: readonly string[]; current: string; labels: Record<string, string> }) {
  const idx = steps.indexOf(current);
  const stopped = idx === -1 && isTerminal(current);
  return (
    <ol className="flex gap-1" aria-label={labels[current] ?? current}>
      {steps.map((s, i) => {
        const done = idx >= i;
        return (
          <li key={s} className="flex-1" title={labels[s] ?? s}>
            <div className={`h-1.5 rounded-full ${stopped ? "bg-red-200" : done ? (i === idx ? "bg-brand-600" : "bg-brand-300") : "bg-slate-200"}`} />
          </li>
        );
      })}
    </ol>
  );
}
