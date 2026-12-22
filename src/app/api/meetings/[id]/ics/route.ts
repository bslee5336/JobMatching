import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { loadThread } from "@/lib/messages";
import { meetingThread } from "@/lib/meetings";
import { orgName } from "@/lib/opportunities";
import { buildIcs } from "@/lib/domain/schedule";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { isLocale } from "@/lib/i18n/config";

// 확정된 일정의 캘린더 파일(.ics). 그 스레드의 참여자(후보자 본인·상대 기관 구성원)만 받을 수 있다
export async function GET(_req: Request, ctx: RouteContext<"/api/meetings/[id]/ics">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 404 });
  const m = await db.meeting.findUnique({ where: { id } });
  const th = m && meetingThread(m);
  if (!m || !th || !m.startAt || !["CONFIRMED", "CANCELLED"].includes(m.status)) return new Response(null, { status: 404 });
  const t = await loadThread(th.kind, th.id, user);
  if (!t) return new Response(null, { status: 404 });

  const lang = isLocale(user.locale) ? user.locale : "vi";
  const d = (await getDictionary(lang)).meetings;
  const counterpart = t.side === "CANDIDATE" ? orgName(t.org, lang) : t.candidateName;
  const url = `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/${lang}/messages/${th.kind}/${th.id}`;
  const description = [
    `${d.with}: ${counterpart}`,
    t.title,
    m.mode === "OFFLINE" ? d.modes.OFFLINE : d.modes.ONLINE,
    m.interpreterOffered ? d.interpreterOffered : m.interpreterRequested ? d.interpreterRequested : "",
    m.note ?? "",
    url,
  ]
    .filter(Boolean)
    .join("\n");
  const ics = buildIcs({
    uid: m.id,
    start: m.startAt,
    durationMin: m.durationMin,
    title: `${th.kind === "app" ? d.interview : d.consultation}: ${t.title} — ${counterpart}`,
    description,
    location: m.location,
    url,
    cancelled: m.status === "CANCELLED",
  });
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="k-bridge-${m.id}.ics"`,
      "Cache-Control": "private, no-store",
    },
  });
}
