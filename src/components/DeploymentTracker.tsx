import { setDeploymentStep } from "@/app/actions/labor";
import { DEPLOYMENT_STEPS, deploymentProgress } from "@/lib/domain/workflow";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { date } from "@/lib/format";
import { Pill } from "./Pill";
import { Icon } from "./ui";

type Dep = { id: string; steps: unknown; status: string };

/** LA-03 송출 절차 진행. editable이면 송출기관이 단계를 체크한다. */
export function DeploymentTracker({ dep, agentName, dict, lang, editable = false }: { dep: Dep; agentName?: string; dict: Dictionary; lang: Locale; editable?: boolean }) {
  const t = dict.labor;
  const steps = (dep.steps ?? {}) as Record<string, string>;
  const done = deploymentProgress(steps);
  return (
    <div className="space-y-2 rounded-xl border border-sky-100 bg-sky-50/60 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium text-sky-900">
          {t.deployTitle}
          {agentName ? ` · ${agentName}` : ""}
        </p>
        <Pill tone={dep.status === "DEPARTED" ? "emerald" : dep.status === "CANCELLED" ? "slate" : "brand"}>
          {t.deployStatus[dep.status as keyof typeof t.deployStatus] ?? dep.status} · {done}/{DEPLOYMENT_STEPS.length}
        </Pill>
      </div>
      <ol className="grid gap-1.5 sm:grid-cols-2">
        {DEPLOYMENT_STEPS.map((s) => {
          const at = steps[s];
          const label = dict.enums.deployStep[s];
          const body = (
            <>
              <span className={`grid size-5 shrink-0 place-items-center rounded-full ${at ? "bg-emerald-500 text-white" : "border border-slate-300 bg-white"}`}>{at && <Icon name="check" className="size-3.5" />}</span>
              <span className={at ? "text-slate-900" : "text-slate-500"}>{label}</span>
              {at && <span className="ml-auto text-xs text-slate-400">{date(new Date(at), lang)}</span>}
            </>
          );
          return (
            <li key={s}>
              {editable && dep.status !== "CANCELLED" ? (
                <form action={setDeploymentStep}>
                  <input type="hidden" name="id" value={dep.id} />
                  <input type="hidden" name="step" value={s} />
                  <input type="hidden" name="done" value={at ? "0" : "1"} />
                  <button className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-white" title={at ? t.undoStep : t.doStep}>
                    {body}
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-2 px-2 py-1">{body}</div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
