import { cancelMeeting, respondMeeting } from "@/app/actions/meetings";
import { listMeetings } from "@/lib/meetings";
import type { Thread } from "@/lib/messages";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { canSchedule, formatBoth, isActiveMeeting, meetingActions, zoneOfCountry } from "@/lib/domain/schedule";
import { ProposeMeetingForm } from "./MeetingForms";
import { Pill, statusTone } from "./Pill";
import { Card, Icon, btn, inputCls } from "./ui";

/** 스레드 위의 면접·상담 일정 (CO-06, SA-03) */
export async function MeetingPanel({ t, lang, dict, orgCountry }: { t: Thread; lang: Locale; dict: Dictionary; orgCountry: string }) {
  const d = dict.meetings;
  const meetings = await listMeetings(t.kind, t.id);
  const schedulable = canSchedule(t.kind, t.status);
  if (meetings.length === 0 && !(schedulable && t.side === "ORG")) return null;
  const active = meetings.some((m) => isActiveMeeting(m));
  const label = t.kind === "app" ? d.interview : d.consultation;

  return (
    <Card className="space-y-4 p-5">
      <h2 className="flex items-center gap-2 font-semibold">
        <Icon name="calendar" className="size-5 text-brand-600" />
        {fmt(d.title, label)}
      </h2>
      {meetings.map((m) => {
        const actions = meetingActions(m, t.side);
        return (
          <div key={m.id} className="space-y-3 rounded-xl border border-slate-100 p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Pill tone={statusTone(m.status === "PROPOSED" ? "PENDING" : m.status === "CONFIRMED" ? "ACCEPTED" : m.status)}>{d.status[m.status as keyof typeof d.status] ?? m.status}</Pill>
              <span className="text-xs text-slate-500">
                {m.durationMin} {d.minutes} · {d.modes[m.mode as "ONLINE" | "OFFLINE"]}
              </span>
            </div>
            {m.status === "CONFIRMED" && m.startAt && <p className="font-semibold text-slate-900">{formatBoth(m.startAt, lang)}</p>}
            {m.status !== "CONFIRMED" && m.status !== "PROPOSED" && m.startAt && <p className="text-slate-500 line-through">{formatBoth(m.startAt, lang)}</p>}
            {m.status === "PROPOSED" && t.side === "ORG" && (
              <ul className="space-y-1 text-slate-700">
                {m.slots.map((s) => (
                  <li key={s.toISOString()}>• {formatBoth(s, lang)}</li>
                ))}
              </ul>
            )}
            {m.location && ["PROPOSED", "CONFIRMED"].includes(m.status) && (
              <p className="text-xs text-slate-600">
                {d.location}:{" "}
                {m.mode === "ONLINE" ? (
                  <a href={m.location} target="_blank" rel="noopener noreferrer" className="break-all text-brand-700 hover:underline">
                    {m.location}
                  </a>
                ) : (
                  m.location
                )}
              </p>
            )}
            {(m.interpreterOffered || m.interpreterRequested) && <p className="text-xs text-violet-700">{m.interpreterOffered ? d.interpreterOffered : d.interpreterRequested}</p>}
            {m.note && <p className="text-xs whitespace-pre-line text-slate-600">{m.note}</p>}
            {m.responseNote && (
              <p className="text-xs text-slate-600">
                {d.reply}: {m.responseNote}
              </p>
            )}
            {m.cancelReason && (
              <p className="text-xs text-red-700">
                {d.cancelReason}: {m.cancelReason}
              </p>
            )}

            {actions.includes("CONFIRM") && (
              <form action={respondMeeting} className="space-y-3 rounded-xl bg-brand-50/60 p-3">
                <input type="hidden" name="id" value={m.id} />
                <p className="text-xs font-medium text-brand-900">{d.pick}</p>
                {m.slots.map((s, i) => (
                  <label key={s.toISOString()} className="flex items-center gap-2">
                    <input type="radio" name="slot" value={s.toISOString()} defaultChecked={i === 0} className="size-4 accent-brand-600" />
                    {formatBoth(s, lang)}
                  </label>
                ))}
                {t.kind === "app" && !m.interpreterOffered && (
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input type="checkbox" name="interpreter" className="size-4 accent-brand-600" />
                    {d.requestInterpreter}
                  </label>
                )}
                <input name="note" maxLength={500} placeholder={d.replyPh} className={inputCls} />
                <div className="flex flex-wrap gap-2">
                  <button name="decision" value="CONFIRM" className={`${btn.base} ${btn.primary} h-9 px-4 text-sm`}>
                    {d.confirm}
                  </button>
                  <button name="decision" value="DECLINE" className={`${btn.base} ${btn.secondary} h-9 px-4 text-sm`}>
                    {d.noneFit}
                  </button>
                </div>
              </form>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {m.status === "CONFIRMED" && m.startAt && (
                <a href={`/api/meetings/${m.id}/ics`} className={`${btn.base} ${btn.secondary} h-8 px-3 text-xs`}>
                  <Icon name="calendar" className="size-3.5" />
                  {d.addToCalendar}
                </a>
              )}
              {actions.includes("CANCEL") && (
                <details className="text-xs">
                  <summary className="cursor-pointer text-red-600 hover:underline">{d.cancel}</summary>
                  <form action={cancelMeeting} className="mt-2 flex flex-wrap gap-2">
                    <input type="hidden" name="id" value={m.id} />
                    <input name="reason" required minLength={2} maxLength={300} placeholder={d.cancelReasonPh} className={`${inputCls} h-9 max-w-xs`} />
                    <button className={`${btn.base} border border-red-200 bg-white text-red-600 hover:bg-red-50 h-9 px-3 text-xs`}>{d.cancelConfirm}</button>
                  </form>
                </details>
              )}
            </div>
          </div>
        );
      })}
      {t.side === "ORG" && schedulable && !active && (
        <details open={meetings.length === 0} className="rounded-xl border border-dashed border-slate-200 p-4">
          <summary className="cursor-pointer text-sm font-medium text-brand-700">{fmt(d.new, label)}</summary>
          <div className="mt-4">
            <ProposeMeetingForm kind={t.kind} id={t.id} defaultZone={zoneOfCountry(orgCountry)} dict={dict} />
          </div>
        </details>
      )}
      {t.side === "ORG" && !schedulable && meetings.length > 0 && <p className="text-xs text-slate-500">{d.stageClosed}</p>}
    </Card>
  );
}

const fmt = (s: string, label: string) => s.replace("{kind}", label);
