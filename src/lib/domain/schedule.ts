// 면접·상담 일정 (CO-06, SA-03) — 순수 함수. 한국(KST, UTC+9)·베트남(ICT, UTC+7)은 서머타임이 없어 고정 시차로 계산한다.

export const ZONES = ["Asia/Seoul", "Asia/Ho_Chi_Minh"] as const;
export type Zone = (typeof ZONES)[number];
export const isZone = (v: unknown): v is Zone => typeof v === "string" && (ZONES as readonly string[]).includes(v);
const OFFSET_MIN: Record<Zone, number> = { "Asia/Seoul": 540, "Asia/Ho_Chi_Minh": 420 };
export const ZONE_SHORT: Record<Zone, string> = { "Asia/Seoul": "KST", "Asia/Ho_Chi_Minh": "ICT" };

/** 기관 국가 기본 시간대 */
export const zoneOfCountry = (country: string): Zone => (country === "VN" ? "Asia/Ho_Chi_Minh" : "Asia/Seoul");

export const MAX_SLOTS = 3;
export const DURATIONS = [15, 30, 45, 60, 90] as const;
export const MEETING_MODES = ["ONLINE", "OFFLINE"] as const;
/** 제안할 수 있는 범위: 지금부터 1시간 뒤 ~ 90일 안 */
const MIN_LEAD_MS = 60 * 60_000;
const MAX_AHEAD_MS = 90 * 86400_000;
/** 일정 전날 알림: 시작 24시간 전부터 */
export const REMINDER_MS = 24 * 3600_000;

/** 일정을 잡을 수 있는 단계 */
export const MEETING_APP_STAGES = ["SCREENING", "INTERVIEW"];
export const MEETING_ENG_STAGES = ["ACCEPTED", "CONSULTING", "CONTRACTED", "IN_PROGRESS"];
export const canSchedule = (kind: "app" | "eng", status: string) => (kind === "app" ? MEETING_APP_STAGES : MEETING_ENG_STAGES).includes(status);

/** "2026-12-24T10:00" (그 시간대의 벽시계 시각) → UTC Date */
export function parseLocal(value: string, zone: Zone): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const utc = Date.UTC(y, mo - 1, d, h, mi) - OFFSET_MIN[zone] * 60_000;
  const back = new Date(utc + OFFSET_MIN[zone] * 60_000);
  if (back.getUTCDate() !== d) return null; // 2월 30일 같은 날짜
  return new Date(utc);
}

/** UTC Date → 그 시간대의 <input type="datetime-local"> 값 */
export function toLocalInput(d: Date, zone: Zone) {
  return new Date(d.getTime() + OFFSET_MIN[zone] * 60_000).toISOString().slice(0, 16);
}

export type SlotError = "none" | "count" | "format" | "past" | "far" | "dup";

/** 제안 시간 검사. 빈 칸은 건너뛰고, 1~3개여야 한다 */
export function parseSlots(values: string[], zone: Zone, now = new Date()): { slots: Date[] } | { error: SlotError } {
  const filled = values.map((v) => v.trim()).filter(Boolean);
  if (filled.length === 0) return { error: "none" };
  if (filled.length > MAX_SLOTS) return { error: "count" };
  const slots: Date[] = [];
  for (const v of filled) {
    const d = parseLocal(v, zone);
    if (!d) return { error: "format" };
    if (d.getTime() < now.getTime() + MIN_LEAD_MS) return { error: "past" };
    if (d.getTime() > now.getTime() + MAX_AHEAD_MS) return { error: "far" };
    if (slots.some((s) => s.getTime() === d.getTime())) return { error: "dup" };
    slots.push(d);
  }
  return { slots: slots.sort((a, b) => a.getTime() - b.getTime()) };
}

/** 한 시간대 표기 (언어별), 예: "12월 24일 (목) 10:00 KST" */
export function formatIn(d: Date, zone: Zone, lang: string) {
  const tag = lang === "ko" ? "ko-KR" : lang === "vi" ? "vi-VN" : "en-US";
  const s = new Intl.DateTimeFormat(tag, { month: "short", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: zone }).format(d);
  return `${s} ${ZONE_SHORT[zone]}`;
}

/** 두 나라 시간을 함께: 보는 사람 쪽 시간대를 먼저 */
export function formatBoth(d: Date, lang: string, first: Zone = lang === "ko" ? "Asia/Seoul" : "Asia/Ho_Chi_Minh") {
  const other: Zone = first === "Asia/Seoul" ? "Asia/Ho_Chi_Minh" : "Asia/Seoul";
  return `${formatIn(d, first, lang)} · ${formatIn(d, other, lang)}`;
}

// ───────── 상태 ─────────

export type MeetingSide = "CANDIDATE" | "ORG";
export type MeetingAction = "CONFIRM" | "DECLINE" | "CANCEL";

/**
 * 후보자: 제안(PROPOSED)에서 하나 고르기(CONFIRM) 또는 '맞는 시간 없음'(DECLINE), 확정된 일정 취소.
 * 기관: 제안·확정 일정 취소. 시작 시간이 지난 확정 일정은 바꾸지 않는다.
 */
export function meetingActions(m: { status: string; startAt: Date | null }, side: MeetingSide, now = new Date()): MeetingAction[] {
  if (m.status === "PROPOSED") return side === "CANDIDATE" ? ["CONFIRM", "DECLINE"] : ["CANCEL"];
  if (m.status === "CONFIRMED" && m.startAt && m.startAt.getTime() > now.getTime()) return ["CANCEL"];
  return [];
}

/** 진행 중인 일정(새로 제안하면 안 됨): 답을 기다리는 제안 또는 아직 끝나지 않은 확정 일정 */
export function isActiveMeeting(m: { status: string; startAt: Date | null; durationMin: number }, now = new Date()) {
  if (m.status === "PROPOSED") return true;
  return m.status === "CONFIRMED" && !!m.startAt && m.startAt.getTime() + m.durationMin * 60_000 > now.getTime();
}

/** 전날 알림을 보낼 때인가 */
export function reminderDue(m: { status: string; startAt: Date | null; reminderSentAt: Date | null }, now = new Date()) {
  if (m.status !== "CONFIRMED" || !m.startAt || m.reminderSentAt) return false;
  const left = m.startAt.getTime() - now.getTime();
  return left > 0 && left <= REMINDER_MS;
}

// ───────── 캘린더 파일 (RFC 5545) ─────────

const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");

/** 75바이트마다 줄을 접는다 (UTF-8 기준, 글자 중간에서 자르지 않음) */
function fold(line: string) {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    const limit = out.length === 0 ? 75 : 74;
    if (enc.encode(cur + ch).length > limit) {
      out.push(cur);
      cur = ch;
    } else cur += ch;
  }
  out.push(cur);
  return out.join("\r\n ");
}

export function buildIcs(e: { uid: string; start: Date; durationMin: number; title: string; description?: string; location?: string | null; url?: string; now?: Date; cancelled?: boolean }) {
  const end = new Date(e.start.getTime() + e.durationMin * 60_000);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//K-Bridge VN//Meetings//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${e.cancelled ? "CANCEL" : "PUBLISH"}`,
    "BEGIN:VEVENT",
    `UID:${e.uid}@k-bridge`,
    `DTSTAMP:${icsDate(e.now ?? new Date())}`,
    `DTSTART:${icsDate(e.start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsText(e.title)}`,
    ...(e.description ? [`DESCRIPTION:${icsText(e.description)}`] : []),
    ...(e.location ? [`LOCATION:${icsText(e.location)}`] : []),
    ...(e.url ? [`URL:${e.url}`] : []),
    `STATUS:${e.cancelled ? "CANCELLED" : "CONFIRMED"}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT30M",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsText(e.title)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** 온라인 회의 링크는 http(s)만 */
export function safeMeetingLink(v: string) {
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}
