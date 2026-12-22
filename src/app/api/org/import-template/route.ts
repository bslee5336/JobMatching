import { currentOrgMember } from "@/lib/auth/org";
import { toCsv } from "@/lib/domain/csv";
import { COLUMNS, columnLabel, valueLabel } from "@/lib/domain/oppImport";
import { defaultLocale, isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { oppKindOf } from "@/lib/org-opportunities";

// 일괄 등록 양식 (엑셀에서 열리는 CSV): 첫 줄은 칸 이름, 둘째 줄은 지우고 쓰는 예시
export async function GET(req: Request) {
  const me = await currentOrgMember();
  const kind = me ? oppKindOf(me.org.type) : null;
  if (!me || !kind) return new Response(null, { status: 404 });
  const l = new URL(req.url).searchParams.get("lang") ?? "";
  const lang = isLocale(l) ? l : defaultLocale;
  const d = await getDictionary(lang);
  const year = new Date().getFullYear() + 1;
  const sample: Record<string, string> = {
    title: d.oppImport.sampleTitle, workCountry: "KR", region: d.countries.KR, visaTypes: "E-7-3", salaryMin: "2500000", salaryMax: "3000000", currency: "KRW", closesAt: `${year}-06-30`, headcount: "5",
    intake: `${year}-09`, tuitionKrwPerSem: "3000000", feeAmount: "20000000", feeCurrency: "VND", descLang: lang, description: d.oppImport.sampleBody, branches: "Hà Nội", minTopik: "3",
  };
  const row = COLUMNS[kind].map((c) => {
    if (c.type === "bool") return d.oppImport.yes;
    const v = sample[c.key] ?? (c.must && c.values ? c.values[0] : "");
    return c.values && v ? valueLabel(c.key, v, d) : v;
  });
  return new Response(toCsv([COLUMNS[kind].map((c) => `${columnLabel(c.key, d)}${c.must ? "*" : ""}`), row]), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="kbridge-template-${kind.toLowerCase()}.csv"`, "Cache-Control": "private, no-store" },
  });
}
