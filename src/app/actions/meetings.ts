"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { isThreadKind, loadThread, type Thread } from "@/lib/messages";
import { meetingThread, meetingWhere, orgRecipients } from "@/lib/meetings";
import { notify } from "@/lib/notify";
import { orgNames } from "@/lib/notify/text";
import { DURATIONS, MEETING_MODES, canSchedule, isActiveMeeting, isZone, meetingActions, parseSlots, safeMeetingLink, type SlotError } from "@/lib/domain/schedule";

export type MeetingState = { error?: "forbidden" | "stage" | "active" | "link" | SlotError; ok?: boolean } | undefined;

const str = (fd: FormData, k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);
const link = (t: Pick<Thread, "kind" | "id">) => `/messages/${t.kind}/${t.id}`;

/** 기관이 시간 1~3개를 제안한다 */
export async function proposeMeeting(_prev: MeetingState, fd: FormData): Promise<MeetingState> {
  const user = await getCurrentUser();
  const kind = String(fd.get("kind") ?? "");
  const id = String(fd.get("id") ?? "");
  if (!user || !isThreadKind(kind)) return { error: "forbidden" };
  const t = await loadThread(kind, id, user);
  if (!t || t.side !== "ORG") return { error: "forbidden" };
  if (!canSchedule(kind, t.status)) return { error: "stage" };
  const open = await db.meeting.findMany({ where: { ...meetingWhere(kind, id), status: { in: ["PROPOSED", "CONFIRMED"] } } });
  if (open.some((m) => isActiveMeeting(m))) return { error: "active" };

  const zone = isZone(fd.get("zone")) ? (fd.get("zone") as "Asia/Seoul" | "Asia/Ho_Chi_Minh") : "Asia/Seoul";
  const parsed = parseSlots(fd.getAll("slot").map(String), zone);
  if ("error" in parsed) return { error: parsed.error };
  const duration = Number(fd.get("durationMin"));
  const durationMin = (DURATIONS as readonly number[]).includes(duration) ? duration : 30;
  const mode = (MEETING_MODES as readonly string[]).includes(String(fd.get("mode"))) ? String(fd.get("mode")) : "ONLINE";
  let location: string | null = str(fd, "location", 300) || null;
  if (location && mode === "ONLINE") {
    location = safeMeetingLink(location);
    if (!location) return { error: "link" };
  }

  const m = await db.meeting.create({
    data: {
      ...meetingWhere(kind, id),
      orgId: t.org.id,
      candidateUserId: t.candidateUserId,
      proposedById: user.id,
      slots: parsed.slots,
      durationMin,
      mode,
      location,
      orgTz: zone,
      note: str(fd, "note", 500) || null,
      interpreterOffered: fd.get("interpreter") === "on",
    },
  });
  await db.auditLog.create({ data: { actorId: user.id, action: "MEETING_PROPOSED", target: `Meeting:${m.id}`, meta: { thread: `${kind}:${id}`, slots: parsed.slots.length } } });
  await notify([t.candidateUserId], "MEETING_PROPOSED", { title: t.title, org: orgNames(t.org) }, link(t));
  refresh();
  return { ok: true };
}

async function loadForUser(meetingId: string) {
  const user = await getCurrentUser();
  if (!user) return null;
  const m = await db.meeting.findUnique({ where: { id: meetingId } });
  const th = m && meetingThread(m);
  if (!m || !th) return null;
  const t = await loadThread(th.kind, th.id, user);
  return t ? { user, m, t } : null;
}

/** 후보자가 시간을 고르거나(CONFIRM) 맞는 시간이 없다고 답한다(DECLINE) */
export async function respondMeeting(fd: FormData) {
  const r = await loadForUser(String(fd.get("id") ?? ""));
  if (!r || r.t.side !== "CANDIDATE") return;
  const { user, m, t } = r;
  const decision = String(fd.get("decision") ?? "");
  if (!meetingActions(m, "CANDIDATE").includes(decision as "CONFIRM" | "DECLINE")) return;
  const note = str(fd, "note", 500) || null;

  if (decision === "CONFIRM") {
    const pick = m.slots.find((s) => s.toISOString() === String(fd.get("slot") ?? ""));
    if (!pick || pick.getTime() <= Date.now()) return;
    const interpreter = !m.interpreterOffered && fd.get("interpreter") === "on";
    const done = await db.meeting.updateMany({ where: { id: m.id, status: "PROPOSED" }, data: { status: "CONFIRMED", startAt: pick, interpreterRequested: interpreter, responseNote: note } });
    if (done.count === 0) return;
    await db.auditLog.create({ data: { actorId: user.id, action: "MEETING_CONFIRMED", target: `Meeting:${m.id}` } });
    await notify(await orgRecipients(t), interpreter ? "MEETING_CONFIRMED_INTERP" : "MEETING_CONFIRMED", { title: t.title, at: pick.toISOString(), note: note ?? "" }, link(t));
  } else {
    const done = await db.meeting.updateMany({ where: { id: m.id, status: "PROPOSED" }, data: { status: "DECLINED", responseNote: note } });
    if (done.count === 0) return;
    await notify(await orgRecipients(t), "MEETING_DECLINED", { title: t.title, note: note ?? "" }, link(t));
  }
  refresh();
}

/** 어느 쪽이든 취소할 수 있다 (사유 필수, 상대에게 보인다) */
export async function cancelMeeting(fd: FormData) {
  const r = await loadForUser(String(fd.get("id") ?? ""));
  if (!r) return;
  const { user, m, t } = r;
  const reason = str(fd, "reason", 300);
  if (reason.length < 2 || !meetingActions(m, t.side).includes("CANCEL")) return;
  const done = await db.meeting.updateMany({ where: { id: m.id, status: m.status }, data: { status: "CANCELLED", cancelReason: reason, canceledById: user.id } });
  if (done.count === 0) return;
  await db.auditLog.create({ data: { actorId: user.id, action: "MEETING_CANCELLED", target: `Meeting:${m.id}`, meta: { from: m.status } } });
  const to = t.side === "ORG" ? [t.candidateUserId] : await orgRecipients(t);
  await notify(to, "MEETING_CANCELLED", { title: t.title, note: reason, ...(m.startAt ? { at: m.startAt.toISOString() } : {}) }, link(t));
  refresh();
}
