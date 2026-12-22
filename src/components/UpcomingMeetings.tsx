import Link from "next/link";
import { meetingThread, meetingTitle, upcomingMeetings } from "@/lib/meetings";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { formatBoth } from "@/lib/domain/schedule";
import { Pill } from "./Pill";
import { Card, Icon } from "./ui";

/** 대시보드: 다가오는 면접·상담 일정과 답을 기다리는 제안 */
export async function UpcomingMeetings({ where, lang, dict }: { where: { candidateUserId: string } | { orgId: string }; lang: Locale; dict: Dictionary }) {
  const list = await upcomingMeetings(where);
  if (list.length === 0) return null;
  const d = dict.meetings;
  const rows = await Promise.all(list.map(async (m) => ({ m, th: meetingThread(m), title: await meetingTitle(m) })));
  return (
    <Card className="space-y-3 p-5">
      <h2 className="flex items-center gap-2 font-semibold">
        <Icon name="calendar" className="size-5 text-brand-600" />
        {d.upcoming}
      </h2>
      <ul className="divide-y text-sm">
        {rows.map(({ m, th, title }) =>
          th ? (
            <li key={m.id}>
              <Link href={`/${lang}/messages/${th.kind}/${th.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 hover:text-brand-700">
                <span className="min-w-0">
                  <span className="font-medium">{title}</span>
                  <span className="ml-2 text-xs text-slate-500">{th.kind === "app" ? d.interview : d.consultation}</span>
                </span>
                {m.status === "CONFIRMED" && m.startAt ? <span className="text-xs text-slate-700">{formatBoth(m.startAt, lang)}</span> : <Pill tone="amber">{d.status.PROPOSED}</Pill>}
              </Link>
            </li>
          ) : null,
        )}
      </ul>
    </Card>
  );
}
