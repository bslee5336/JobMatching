import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: {} }));
import { isPrivateIp, leadActions, matchSchools, mentionsE9, monthlyKrw, normalizeName, parseKstDayEnd, parseSchoolList, safeUrl, scrubContacts, statusAfterSync, syncDue, unwrapGoogle, type LeadInput } from "./leads";
import { dataGoError, latestEdition, latestYear, parseFeed, parseForeignStudents, parseKotra, parseUniversities, parseWork24, work24Error } from "@/lib/leads/parse";
import { value } from "@/lib/leads/xml";
import { draftFromLead, eduOf } from "@/lib/leads/draft";
import { toResearchLeads } from "@/lib/ai/research";

const now = new Date("2026-12-22T00:00:00Z");
const DAY = 86400_000;

describe("sync schedule", () => {
  const ago = (ms: number) => new Date(now.getTime() - ms);
  it("runs when due, backs off after an error, never overlaps", () => {
    expect(syncDue("WORK24", null, null, now)).toBe(true);
    expect(syncDue("WORK24", ago(DAY / 4), { status: "OK", startedAt: ago(DAY / 4) }, now)).toBe(false);
    expect(syncDue("WORK24", ago(DAY), { status: "ERROR", startedAt: ago(10 * 60_000) }, now)).toBe(false);
    expect(syncDue("WORK24", ago(DAY), { status: "ERROR", startedAt: ago(2 * 3600_000) }, now)).toBe(true);
    expect(syncDue("WORK24", null, { status: "RUNNING", startedAt: ago(60_000) }, now)).toBe(false);
    expect(syncDue("WORK24", null, { status: "RUNNING", startedAt: ago(DAY) }, now)).toBe(true);
  });
});

describe("normalizers", () => {
  it("names, pay, dates", () => {
    expect(normalizeName("(주) 한빛 정밀")).toBe(normalizeName("주식회사 한빛정밀"));
    expect(monthlyKrw("연봉", "36000000")).toBe(3_000_000);
    expect(monthlyKrw("연봉", "3600")).toBe(3_000_000);
    expect(monthlyKrw("월급", "2,500,000")).toBe(2_500_000);
    expect(monthlyKrw("시급", "10320")).toBe(2_156_880);
    expect(monthlyKrw("일급", "100000")).toBeNull();
    expect(parseKstDayEnd("채용시까지  26-12-31")?.toISOString()).toBe("2026-12-31T14:59:59.000Z");
    expect(parseKstDayEnd("20270105")?.toISOString()).toBe("2027-01-05T14:59:59.000Z");
    expect(parseKstDayEnd("상시채용")).toBeNull();
  });
  it("detects E-9 without catching E-90 or words", () => {
    expect(mentionsE9("외국인(E-9) 생산직")).toBe(true);
    expect(mentionsE9("E9비자 가능")).toBe(true);
    expect(mentionsE9("고용허가제 근로자")).toBe(true);
    expect(mentionsE9("TYPE-90 / E-7 가능")).toBe(false);
  });
  it("removes personal contacts but keeps dates and pay", () => {
    expect(scrubContacts("문의 010-1234-5678, 02-123-4567, hr.kim@corp.co.kr")).not.toMatch(/\d{4}|@/);
    expect(scrubContacts("2026-12-31 마감, 월 2,500,000원")).toBe("2026-12-31 마감, 월 2,500,000원");
  });
  it("urls", () => {
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(unwrapGoogle("https://www.google.com/url?rct=j&url=https://snu.ac.kr/a%3Fb%3D1&ct=ga")).toBe("https://snu.ac.kr/a?b=1");
    for (const ip of ["127.0.0.1", "10.1.1.1", "169.254.169.254", "172.20.0.1", "192.168.0.1", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "0.0.0.0"]) expect(isPrivateIp(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "172.32.0.1", "2404:6800:4004::1"]) expect(isPrivateIp(ip), ip).toBe(false);
  });
});

describe("review rules", () => {
  const l = { kind: "JOB", status: "NEW", title: "통역", url: "https://a.b/", orgId: null as string | null, closesAt: null as Date | null };
  it("offers only valid actions", () => {
    expect(leadActions(l, now)).toEqual(["APPROVE", "INVITE", "DISMISS"]);
    expect(leadActions({ ...l, orgId: "o" }, now)).toEqual(["APPROVE", "DRAFT", "DISMISS"]);
    expect(leadActions({ ...l, title: "E-9 생산직" }, now)).toEqual(["DISMISS"]);
    expect(leadActions({ ...l, closesAt: new Date(now.getTime() - 1) }, now)).not.toContain("APPROVE");
    expect(leadActions({ ...l, kind: "UNIVERSITY" }, now)).toEqual(["INVITE", "DISMISS"]);
    expect(leadActions({ ...l, status: "DISMISSED" }, now)).toEqual(["REOPEN"]);
    expect(leadActions({ ...l, status: "EXPIRED" }, now)).toEqual([]);
  });
  it("re-reviews changed content, keeps dismissals, expires and revives", () => {
    const prev = { status: "APPROVED", title: "A", orgName: "O", url: "https://a.b/" };
    const next = { source: "WORK24", externalId: "1", kind: "JOB", title: "A", orgName: "O", url: "https://a.b/", data: {} } as LeadInput;
    expect(statusAfterSync(prev, next, now)).toBe("APPROVED");
    expect(statusAfterSync(prev, { ...next, title: "B" }, now)).toBe("NEW");
    expect(statusAfterSync({ ...prev, status: "DISMISSED" }, { ...next, title: "B" }, now)).toBe("DISMISSED");
    expect(statusAfterSync(prev, { ...next, closesAt: new Date(now.getTime() - 1) }, now)).toBe("EXPIRED");
    expect(statusAfterSync({ ...prev, status: "EXPIRED" }, next, now)).toBe("NEW");
  });
});

describe("IEQAS list", () => {
  it("matches short names and all campuses, reports the rest", () => {
    const names = parseSchoolList("일반대학 (3교)\n1. 가나대, 다라대학교 · 마바대\n");
    expect(names).toContain("가나대");
    const r = matchSchools(["가나대", "다라대학교", "없는대"], [
      { id: "1", title: "가나대학교", baseName: "가나대학교" },
      { id: "2", title: "가나대학교_분교", baseName: "가나대학교" },
      { id: "3", title: "국립다라대학교", baseName: "국립다라대학교" },
    ]);
    expect(r.ids.sort()).toEqual(["1", "3"]);
    expect(r.unmatched).toEqual(["없는대"]);
  });
});

describe("official responses", () => {
  const wrap = (items: string, code = "00") => `<response><header><resultCode>${code}</resultCode><resultMsg>M</resultMsg></header><body><items>${items}</items><totalCount>2</totalCount></body></response>`;
  it("data.go.kr errors", () => {
    expect(dataGoError("<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>E</errMsg><returnAuthMsg>등록되지 않은 서비스키</returnAuthMsg><returnReasonCode>30</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>")).toBe("30 등록되지 않은 서비스키");
    expect(dataGoError(wrap(""))).toBeNull();
    expect(dataGoError(wrap("", "99"))).toBe("99 M");
    expect(dataGoError("<html>")).toBe("unexpected response");
  });
  it("universities", () => {
    const u = parseUniversities(wrap("<item><schlId>0000001</schlId><schlKrnNm>가나대학교</schlKrnNm><schlFullNm>가나대학교_본교</schlFullNm><znNm>서울</znNm><schlDivNm>대학교</schlDivNm></item><item><schlId>2</schlId><schlKrnNm>다라사이버대학교</schlKrnNm></item>"));
    expect(u).toHaveLength(1);
    expect(u[0]).toMatchObject({ externalId: "0000001", title: "가나대학교_본교", orgName: "가나대학교", region: "서울" });
    expect(latestYear(wrap("<item><yearVal>2024</yearVal></item><item><yearVal>2026</yearVal></item>"))).toBe(2026);
    expect(parseForeignStudents(wrap("<item><indctVal1>1,234</indctVal1></item>"))).toBe(1234);
    expect(parseForeignStudents(wrap(""))).toBeNull();
  });
  it("KOTRA: newest edition, Vietnam only, no duplicates", () => {
    expect(latestEdition({ paths: { "/a": { get: { summary: "x_20250703" } }, "/b": { get: { summary: "x_20260904" } } } })?.path).toBe("/b");
    const row = { 진출국가: "베트남", 기업명국문: "한빛", 기업명영문: "Hanbit", 관할무역관: "하노이무역관" };
    const r = parseKotra([row, row, { ...row, 진출국가: "중국" }]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ country: "VN", region: "하노이", nameEn: "Hanbit" });
  });
  it("Work24", () => {
    expect(work24Error("<GO24><error>없는 서비스</error></GO24>")).toBe("없는 서비스");
    const { total, items } = parseWork24(`<wantedRoot><total>1</total><wanted><wantedAuthNo>K1</wantedAuthNo><company>한빛</company><busino>123-45-67890</busino><indTpNm/><title><![CDATA[베트남어 통역 <급구> 010-1111-2222]]></title><salTpNm>월급</salTpNm><minSal>2500000</minSal><maxSal>0</maxSal><closeDt>26-12-31</closeDt><wantedInfoUrl>https://www.work24.go.kr/a?x=1&amp;y=2</wantedInfoUrl><detailAddr>비공개</detailAddr></wanted></wantedRoot>`);
    expect(total).toBe(1);
    expect(items[0]).toMatchObject({ bizRegNo: "1234567890", url: "https://www.work24.go.kr/a?x=1&y=2", data: { salaryMin: 2500000, salaryMax: null } });
    expect(JSON.stringify(items[0])).not.toMatch(/010-1111|비공개/);
  });
  it("xml: self-closing tags do not swallow later values", () => {
    expect(value("<a><b /><c>1</c><b>2</b></a>", "b")).toBe("2");
  });
});

describe("feeds and research", () => {
  it("RSS and Atom with keywords", () => {
    const rss = `<rss><channel><item><title>외국인 유학생 모집</title><link>https://a.ac.kr/1</link></item><item><title>식단</title><link>https://a.ac.kr/2</link></item></channel></rss>`;
    expect(parseFeed(rss, { name: "f", keywords: ["유학생"] }).map((x) => x.url)).toEqual(["https://a.ac.kr/1"]);
    const atom = `<feed xmlns="x"><entry><title type="html">&lt;b&gt;베트남&lt;/b&gt; 채용</title><link href="https://www.google.com/url?url=https://b.kr/3&amp;ct=ga"/><published>2026-12-20T00:00:00Z</published></entry></feed>`;
    expect(parseFeed(atom, { name: "f", keywords: [] })[0]).toMatchObject({ title: "베트남 채용", url: "https://b.kr/3" });
    expect(() => parseFeed("<html></html>", { name: "f", keywords: [] })).toThrow();
  });
  it("drops links that were not in the search results", () => {
    const item = { title: "모집", organization: "가나대", country: "KR", url: "https://a.ac.kr/1", summary: "s", deadline: null };
    const r = toResearchLeads({ items: [item, { ...item, url: "https://made.up/1" }] }, new Set(["https://a.ac.kr/1"]));
    expect(r.leads).toHaveLength(1);
    expect(r.dropped).toBe(1);
  });
});

it("draft leaves the visa empty so it cannot be published as is", () => {
  const d = draftFromLead({ title: "통역", region: null, url: null, closesAt: null, data: { minEdu: "대졸(4년)" } }, "o", "INTERPRETER");
  expect(d).toMatchObject({ status: "DRAFT", visaTypes: [], minEdu: "BACHELOR", salaryMin: 0 });
  expect(eduOf("학력무관")).toBeNull();
});
