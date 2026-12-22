import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { mapHeader, rowToForm } from "./oppImport";
import { parseOpportunity } from "./oppInput";
import { decodeCsv, parseCsv, sharedStrings, sheetDate, sheetRows } from "./sheet";
import { lastDays, niceMax, sourceOf, viewKey, vnDay, weekStart } from "./traffic";

const dicts = ["ko", "vi", "en"].map((l) => JSON.parse(readFileSync(`src/dictionaries/${l}.json`, "utf8")) as Dictionary);

describe("표 읽기", () => {
  it("따옴표, 줄바꿈, 구분자가 다른 CSV", () => {
    expect(parseCsv('a,b\r\n"x, ""y""\nz",2\r\n')).toEqual([["a", "b"], ['x, "y"\nz', "2"]]);
    expect(parseCsv("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("글자 방식: UTF-8 BOM, CP949, UTF-16", () => {
    expect(decodeCsv(new TextEncoder().encode("\uFEFF제목"))).toBe("제목");
    expect(decodeCsv(new Uint8Array([0xc1, 0xa6, 0xb8, 0xf1]))).toBe("제목");
    expect(decodeCsv(new Uint8Array([0xff, 0xfe, 0x1c, 0xc8]))).toBe("제");
  });
  it("시트: 공유 문자열, 건너뛴 칸, 직접 쓴 글", () => {
    const shared = sharedStrings("<sst><si><t>제목</t></si><si><r><t>A&amp;</t></r><r><t xml:space=\"preserve\"> B</t></r></si></sst>");
    expect(shared).toEqual(["제목", "A& B"]);
    const xml = '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="2"/><row r="3"><c r="B3"><v>46387</v></c><c r="C3" t="inlineStr"><is><t>글</t></is></c></row></sheetData>';
    expect(sheetRows(xml, shared)).toEqual([["제목", "", "A& B"], [], ["", "46387", "글"]]);
  });
  it("날짜", () => {
    expect(sheetDate("46387")).toBe("2026-12-31");
    expect(sheetDate("2027. 1. 5")).toBe("2027-01-05");
    expect(sheetDate("5/1/2027")).toBe("2027-01-05");
    expect(sheetDate("미정")).toBe("미정");
  });
});

describe("일괄 등록", () => {
  const head = ["제목*", "직무", "Quốc gia làm việc", "근무 지역", "비자 유형", "최소 월급", "통화", "상세 설명", "작성 언어", "마감일", "숙소 제공"];
  const [ko, vi] = dicts;
  head[2] = vi.orgOpp.fields.workCountry;
  const cat = Object.entries(ko.enums.jobCategory)[0];
  const row = ["용접", cat[1], "한국", "경기", "e-7-4, E-7-1", "2,500,000원", "krw", "자세한 설명을 적습니다", "한국어", "2099-12-31", "예"];
  it("칸 이름은 세 언어와 코드 모두 된다", () => {
    const { at, missing } = mapHeader("JOB", head, dicts);
    expect(missing).toEqual([]);
    const { fd, unknown } = rowToForm("JOB", row, at, dicts);
    expect(unknown).toEqual([]);
    const p = parseOpportunity("JOB", fd, ["E-9"]);
    expect(p).toMatchObject({ kind: "JOB", data: { category: cat[0], workCountry: "KR", visaTypes: ["E-7-4", "E-7-1"], salaryMin: 2_500_000, currency: "KRW", housing: true } });
  });
  it("필수 칸이 없으면 알린다", () => expect(mapHeader("JOB", ["제목"], dicts).missing).toContain("description"));
  it("금지 비자와 모르는 값", () => {
    const { at } = mapHeader("JOB", head, dicts);
    expect(parseOpportunity("JOB", rowToForm("JOB", row.with(4, "E-9"), at, dicts).fd, ["E-9"])).toMatchObject({ error: "forbiddenVisa" });
    expect(rowToForm("JOB", row.with(4, "E-7-4, 아무거나"), at, dicts).unknown).toEqual(["visaTypes"]);
    expect(parseOpportunity("JOB", rowToForm("JOB", row.with(9, "2020-01-01"), at, dicts).fd, [])).toMatchObject({ error: "deadline" });
  });
});

describe("방문 통계", () => {
  it("공개 화면만 센다", () => {
    expect(viewKey("/ko")).toBe("view:home");
    expect(viewKey("/vi/opportunities/jobs/cmabc1234567")).toBe("view:JOB:cmabc1234567");
    expect(viewKey("/ko/for/university?x=1")).toBe("view:for-university");
    for (const p of ["/ko/dashboard", "/ko/reset/abc", "/ko/orgs/../x", "/api/hit", "/ko/opportunities/jobs/a:b"]) expect(viewKey(p)).toBeNull();
  });
  it("유입 경로", () => {
    expect(sourceOf("Zalo", "", "k.vn")).toBe("zalo");
    expect(sourceOf("a b<script>", "https://www.google.com.vn/", "k.vn")).toBe("google");
    expect(sourceOf("", "https://k.vn/ko", "k.vn:3100")).toBe("direct");
    expect(sourceOf("", "https://notfacebook.com/", "k.vn")).toBe("other-site");
    expect(sourceOf("", "", "k.vn")).toBe("direct");
  });
  it("베트남 날짜와 주", () => {
    expect(vnDay(new Date("2026-12-22T17:30:00Z"))).toBe("2026-12-23");
    expect(lastDays(3, new Date("2027-01-01T05:00:00Z"))).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
    expect(weekStart("2026-12-27")).toBe("2026-12-21");
  });
  it("눈금은 정수로 나뉜다", () => {
    for (const v of [0, 1, 5, 9, 13, 37, 101, 999, 12345]) {
      expect(niceMax(v)).toBeGreaterThanOrEqual(v);
      expect(niceMax(v) % 4).toBe(0);
    }
  });
});
