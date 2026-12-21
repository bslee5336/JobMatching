import { describe, expect, it } from "vitest";
import { availableCaptions, parseWhisperJson, toWebVtt } from "./transcript";

const sample = {
  result: { language: "ko" },
  transcription: [
    { offsets: { from: 0, to: 2400 }, text: " 안녕하십니까." },
    { offsets: { from: 2400, to: 6100 }, text: "  저는 응우옌 반 터입니다.  " },
    { offsets: { from: 6100, to: 7000 }, text: " [음악]" },
    { offsets: { from: 7000, to: 7000 }, text: " " },
    { offsets: { from: "x", to: 9000 }, text: "bad" },
  ],
};

describe("parseWhisperJson", () => {
  it("문장·시간·언어를 읽고 무음 표시·빈 문장·잘못된 값은 뺀다", () => {
    const r = parseWhisperJson(sample);
    expect(r.lang).toBe("ko");
    expect(r.segments).toEqual([
      { s: 0, e: 2.4, t: "안녕하십니까." },
      { s: 2.4, e: 6.1, t: "저는 응우옌 반 터입니다." },
    ]);
  });
  it("형식이 아니면 빈 결과", () => {
    expect(parseWhisperJson(null)).toEqual({ lang: null, segments: [] });
    expect(parseWhisperJson({ transcription: "x" })).toEqual({ lang: null, segments: [] });
  });
});

describe("toWebVtt", () => {
  it("WebVTT 시간 형식, 번역 문장 사용, 자막 문법 깨는 문자 처리", () => {
    const segs = [
      { s: 0, e: 2.4, t: "안녕" },
      { s: 61.5, e: 62, t: "a --> b <i>" },
    ];
    const v = toWebVtt(segs);
    expect(v.startsWith("WEBVTT\n\n1\n00:00:00.000 --> 00:00:02.400\n안녕\n")).toBe(true);
    expect(v).toContain("00:01:01.500 --> 00:01:02.000\na → b &lt;i>");
    expect(toWebVtt(segs, ["Xin chào", "b"])).toContain("Xin chào");
  });
});

describe("availableCaptions", () => {
  it("원문 언어 + 문장 수가 맞는 번역만", () => {
    expect(availableCaptions("ko", { vi: ["a", "b"], en: ["a"] }, 2)).toEqual(["ko", "vi"]);
    expect(availableCaptions("ja", {}, 2)).toEqual([]);
    expect(availableCaptions("ko", { vi: [] }, 0)).toEqual(["ko"]);
  });
});
