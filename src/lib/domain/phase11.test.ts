import { describe, expect, it } from "vitest";
import { docxText, planFill, ruleExtract, scrubCv, sniffCv, type ProfileNow } from "./cv";

const CV = `NGUYỄN VĂN AN
Họ và tên: Nguyễn Văn An
Ngày sinh: 12/03/1998
Địa chỉ: 12 Cầu Giấy, Hà Nội
SĐT: 0912 345 678 | Email: an.nguyen@gmail.com
Liên hệ 0987654321 hoặc facebook.com/an.nguyen
KINH NGHIỆM
2020 - 2023: Vận hành máy CNC tại Công ty ABC (3 năm kinh nghiệm)
Nguyễn Văn An phụ trách đọc bản vẽ AutoCAD
HỌC VẤN
Tốt nghiệp cao đẳng cơ khí 2019
Mức lương 15.000.000`;

describe("resume text", () => {
  const s = scrubCv(CV, "Nguyễn Văn An");
  it("removes names, contacts, birth date and address before anything leaves the server", () => {
    for (const x of ["Nguyễn Văn An", "NGUYỄN", "12/03/1998", "Cầu Giấy", "0912", "0987654321", "gmail", "facebook"]) expect(s).not.toContain(x);
  });
  it("keeps the work history", () => {
    for (const x of ["2020 - 2023", "CNC", "AutoCAD", "cao đẳng", "15.000.000"]) expect(s).toContain(x);
  });
  it("reads what is clearly written when AI is not available", () => {
    const e = ruleExtract(s);
    expect(e.jobCategories[0]).toBe("MANUFACTURING");
    expect(e).toMatchObject({ experienceMonths: 36, highestEdu: "COLLEGE", goals: [] });
    expect(e.skills).toEqual(["CNC", "AutoCAD"]);
    expect(ruleExtract("JavaScript 개발자, 경력 5년, 학사")).toMatchObject({ jobCategories: ["IT"], skills: ["JavaScript"], experienceMonths: 60, highestEdu: "BACHELOR" });
    expect(ruleExtract("xin chào")).toMatchObject({ jobCategories: [], skills: [], experienceMonths: null, highestEdu: null });
  });
  it("detects file types by content", () => {
    expect(sniffCv(Buffer.from("%PDF-1.7"))).toBe("pdf");
    expect(sniffCv(Buffer.from([0x50, 0x4b, 3, 4, 0]))).toBe("docx");
    expect(sniffCv(Buffer.from("<html>"))).toBeNull();
    expect(docxText("<w:document><w:p><w:r><w:t>A &amp; B</w:t></w:r></w:p><w:p><w:t>C</w:t></w:p></w:document>")).toBe("A & B\nC\n");
  });
});

describe("filling the profile", () => {
  const empty: ProfileNow = { skills: [], experienceMonths: null, highestEdu: null, goals: [], jobCategories: [], studyLevels: [], majors: [] };
  const e = ruleExtract(scrubCv(CV, "x"));
  it("fills blanks and starts with a job goal", () => {
    const r = planFill(empty, e);
    expect(r.patch).toMatchObject({ skills: ["CNC", "AutoCAD"], experienceMonths: 36, highestEdu: "COLLEGE", goals: ["JOB_KR"] });
    expect(r.conflicts).toEqual([]);
  });
  it("never overwrites what the user wrote", () => {
    const r = planFill({ ...empty, skills: ["cnc"], experienceMonths: 12, highestEdu: "BACHELOR", goals: ["STUDY_LANG"], jobCategories: ["IT"] }, e);
    expect(r.patch).toEqual({ skills: ["cnc", "AutoCAD"] });
    expect(r.conflicts.sort()).toEqual(["experienceMonths", "highestEdu", "jobCategories"]);
  });
});

import { byDeadline, daysLeft, deadlineInput, isPast, parseDeadline } from "./deadline";
import { toCsv } from "./csv";

describe("deadlines (Korea time)", () => {
  it("lasts until the end of that day", () => {
    const d = parseDeadline("2027-01-31")!;
    expect(d.toISOString()).toBe("2027-01-31T14:59:59.000Z");
    expect(deadlineInput(d)).toBe("2027-01-31");
    expect(isPast(d, new Date("2027-01-31T14:00:00Z"))).toBe(false);
    expect(isPast(d, new Date("2027-01-31T15:00:00Z"))).toBe(true);
    expect(parseDeadline("")).toBeNull();
    for (const bad of ["2027-02-30", "31/01/2027", "x"]) expect(parseDeadline(bad)).toBeUndefined();
  });
  it("counts Korean calendar days", () => {
    const d = parseDeadline("2027-01-31")!;
    expect(daysLeft(d, new Date("2027-01-30T16:00:00Z"))).toBe(0);
    expect(daysLeft(d, new Date("2027-01-30T14:00:00Z"))).toBe(1);
    expect(daysLeft(d, new Date("2027-01-31T16:00:00Z"))).toBe(-1);
  });
  it("puts postings without a deadline last", () => {
    const [a, b] = [parseDeadline("2027-01-02"), parseDeadline("2027-01-01")] as Date[];
    expect(byDeadline([{ closesAt: null }, { closesAt: a }, { closesAt: b }]).map((x) => x.closesAt)).toEqual([b, a, null]);
  });
});

it("CSV cells cannot run as spreadsheet formulas", () => {
  expect(toCsv([["=HYPERLINK(1)", "a,b", 'say "hi"', -3, null]])).toBe('\uFEFF\'=HYPERLINK(1),"a,b","say ""hi""",-3,\r\n');
});
