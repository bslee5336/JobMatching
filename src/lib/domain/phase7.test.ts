import { describe, expect, it } from "vitest";
import { buildIcs, canSchedule, formatBoth, isActiveMeeting, meetingActions, parseLocal, parseSlots, reminderDue, safeMeetingLink, toLocalInput } from "./schedule";
import { isMeaningful, normalizeSearch, publishedAfter, sameSearch, searchPath, shouldAlert } from "./savedSearch";
import { agencyRecord, canRemoveMember, guardianDecisionOk, isMinor, maskName, rate, ratingSummary } from "./trust";

const NOW = new Date("2026-12-22T03:00:00Z"); // 서울 12:00, 하노이 10:00

describe("일정", () => {
  it("시간대 벽시계 시각을 UTC로", () => {
    expect(parseLocal("2026-12-24T10:00", "Asia/Seoul")?.toISOString()).toBe("2026-12-24T01:00:00.000Z");
    expect(parseLocal("2026-12-24T10:00", "Asia/Ho_Chi_Minh")?.toISOString()).toBe("2026-12-24T03:00:00.000Z");
    expect(parseLocal("2026-02-30T10:00", "Asia/Seoul")).toBeNull();
    expect(parseLocal("oops", "Asia/Seoul")).toBeNull();
    expect(toLocalInput(new Date("2026-12-24T01:00:00Z"), "Asia/Seoul")).toBe("2026-12-24T10:00");
  });

  it("제안 시간 검사", () => {
    expect(parseSlots(["", ""], "Asia/Seoul", NOW)).toEqual({ error: "none" });
    expect(parseSlots(["2026-12-22T12:30"], "Asia/Seoul", NOW)).toEqual({ error: "past" }); // 30분 뒤
    expect(parseSlots(["2027-06-01T10:00"], "Asia/Seoul", NOW)).toEqual({ error: "far" });
    expect(parseSlots(["2026-12-24T10:00", "2026-12-24T10:00"], "Asia/Seoul", NOW)).toEqual({ error: "dup" });
    expect(parseSlots(["a", "b", "c", "d"], "Asia/Seoul", NOW)).toEqual({ error: "count" });
    const ok = parseSlots(["2026-12-25T09:00", "2026-12-24T15:00"], "Asia/Seoul", NOW);
    expect("slots" in ok && ok.slots.map((d) => d.toISOString())).toEqual(["2026-12-24T06:00:00.000Z", "2026-12-25T00:00:00.000Z"]);
  });

  it("두 나라 시간을 함께 보여 준다", () => {
    const s = formatBoth(new Date("2026-12-24T01:00:00Z"), "ko");
    expect(s).toContain("10:00 KST");
    expect(s).toContain("08:00 ICT");
    expect(formatBoth(new Date("2026-12-24T01:00:00Z"), "vi").indexOf("ICT")).toBeLessThan(formatBoth(new Date("2026-12-24T01:00:00Z"), "vi").indexOf("KST"));
  });

  it("상태별 할 수 있는 일", () => {
    expect(meetingActions({ status: "PROPOSED", startAt: null }, "CANDIDATE", NOW)).toEqual(["CONFIRM", "DECLINE"]);
    expect(meetingActions({ status: "PROPOSED", startAt: null }, "ORG", NOW)).toEqual(["CANCEL"]);
    expect(meetingActions({ status: "CONFIRMED", startAt: new Date("2026-12-23T00:00:00Z") }, "CANDIDATE", NOW)).toEqual(["CANCEL"]);
    expect(meetingActions({ status: "CONFIRMED", startAt: new Date("2026-12-21T00:00:00Z") }, "ORG", NOW)).toEqual([]);
    expect(meetingActions({ status: "CANCELLED", startAt: null }, "ORG", NOW)).toEqual([]);
    expect(canSchedule("app", "INTERVIEW")).toBe(true);
    expect(canSchedule("app", "SUBMITTED")).toBe(false);
    expect(canSchedule("eng", "CONSULTING")).toBe(true);
  });

  it("진행 중인 일정·전날 알림", () => {
    expect(isActiveMeeting({ status: "CONFIRMED", startAt: new Date("2026-12-22T02:45:00Z"), durationMin: 30 }, NOW)).toBe(true); // 진행 중
    expect(isActiveMeeting({ status: "CONFIRMED", startAt: new Date("2026-12-22T02:00:00Z"), durationMin: 30 }, NOW)).toBe(false);
    expect(isActiveMeeting({ status: "DECLINED", startAt: null, durationMin: 30 }, NOW)).toBe(false);
    const m = { status: "CONFIRMED", startAt: new Date("2026-12-23T01:00:00Z"), reminderSentAt: null };
    expect(reminderDue(m, NOW)).toBe(true);
    expect(reminderDue({ ...m, reminderSentAt: NOW }, NOW)).toBe(false);
    expect(reminderDue({ ...m, startAt: new Date("2026-12-24T01:00:00Z") }, NOW)).toBe(false);
  });

  it("캘린더 파일", () => {
    const ics = buildIcs({ uid: "m1", start: new Date("2026-12-24T01:00:00Z"), durationMin: 45, title: "Phỏng vấn; CNC, Hwaseong", location: "https://meet.example.com/x", now: NOW });
    expect(ics).toContain("DTSTART:20261224T010000Z\r\n");
    expect(ics).toContain("DTEND:20261224T014500Z\r\n");
    expect(ics).toContain("SUMMARY:Phỏng vấn\\; CNC\\, Hwaseong");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    const long = buildIcs({ uid: "m2", start: NOW, durationMin: 30, title: "가".repeat(60), now: NOW });
    for (const line of long.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(safeMeetingLink("javascript:alert(1)")).toBeNull();
    expect(safeMeetingLink("https://zoom.us/j/1")).toBe("https://zoom.us/j/1");
  });
});

describe("저장 검색", () => {
  it("쓸 수 있는 조건만 남긴다", () => {
    expect(normalizeSearch({ tab: "jobs", country: "KR", category: "WELDING", level: "MASTER", q: " hàn " })).toEqual({ tab: "jobs", country: "KR", category: "WELDING", q: "hàn" });
    expect(normalizeSearch({ tab: "programs", level: "BACHELOR", country: "KR" })).toEqual({ tab: "programs", level: "BACHELOR" });
    expect(normalizeSearch({ tab: "jobs", visa: "grad", country: "VN" })).toEqual({ tab: "jobs", grad: true });
    expect(normalizeSearch({ tab: "x", category: "nope" })).toEqual({ tab: "jobs" });
    expect(isMeaningful({ tab: "jobs" })).toBe(false);
    expect(isMeaningful({ tab: "agencies", q: "Seoul" })).toBe(true);
  });

  it("주소·중복", () => {
    expect(searchPath({ tab: "jobs", country: "KR", q: "cnc" })).toBe("/opportunities?tab=jobs&country=KR&q=cnc");
    expect(sameSearch(normalizeSearch({ tab: "jobs", q: "cnc", country: "KR" }), normalizeSearch({ country: "KR", q: "cnc " }))).toBe(true);
  });

  it("알림 간격", () => {
    expect(shouldAlert(0, null, NOW)).toBe(false);
    expect(shouldAlert(2, null, NOW)).toBe(true);
    expect(shouldAlert(2, new Date(NOW.getTime() - 3600_000), NOW)).toBe(false);
    expect(shouldAlert(2, new Date(NOW.getTime() - 13 * 3600_000), NOW)).toBe(true);
    expect(publishedAfter(NOW).OR).toHaveLength(2);
  });
});

describe("보호자·실적·후기·팀", () => {
  it("미성년 판단", () => {
    expect(isMinor(new Date("2009-12-23"), NOW)).toBe(true); // 내일 17세 → 아직 16
    expect(isMinor(new Date("2008-12-22"), NOW)).toBe(false); // 오늘 18세
    expect(isMinor(null, NOW)).toBe(false);
    expect(guardianDecisionOk("PENDING", "APPROVED")).toBe(true);
    expect(guardianDecisionOk("APPROVED", "APPROVED")).toBe(false);
    expect(guardianDecisionOk("APPROVED", "REVOKED")).toBe(true);
  });

  it("유학원 실적", () => {
    const r = agencyRecord(["REQUESTED", "DECLINED", "ACCEPTED", "COMPLETED", "COMPLETED"], ["PENDING_STUDENT", "SUBMITTED", "OFFERED", "COMPLETED", "VISA_DENIED", "REJECTED"]);
    expect(r).toEqual({ students: 3, completedConsults: 2, proxyApplications: 5, admitted: 2, enrolled: 1, visaDenied: 1 });
    expect(rate(2, 4)).toBeNull();
    expect(rate(2, 5)).toBe(40);
  });

  it("후기 요약·이름 가리기", () => {
    expect(ratingSummary([])).toMatchObject({ avg: null, count: 0 });
    expect(ratingSummary([5, 4, 4])).toEqual({ avg: 4.3, count: 3, dist: [0, 0, 0, 2, 1] });
    expect(maskName("Trần Văn An")).toBe("Trần V. A.");
    expect(maskName("Lan")).toBe("L***");
  });

  it("구성원 내보내기", () => {
    expect(canRemoveMember({ role: "OWNER", userId: "a" }, { role: "MEMBER", userId: "b" })).toBe(true);
    expect(canRemoveMember({ role: "MEMBER", userId: "a" }, { role: "MEMBER", userId: "b" })).toBe(false);
    expect(canRemoveMember({ role: "OWNER", userId: "a" }, { role: "OWNER", userId: "a" })).toBe(false);
  });
});
