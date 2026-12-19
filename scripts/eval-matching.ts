// 매칭 평가 실행: npm run eval:matching            → 규칙·사전 점수만 (무료)
//                 npm run eval:matching -- --ai    → Claude 재순위까지 (API 요금 발생, ANTHROPIC_API_KEY 필요)
// 지표: 제외 위반(INELIGIBLE 노출) 0건, 상위3 적중률, Guard 이유 검증 통과율(목표 ≥ 95%)
import "dotenv/config";
import { CASES } from "../eval/matching-v1";
import { evaluateAgencyService, evaluateJob, evaluateProgram, type Verdict } from "../src/lib/domain/eligibility";
import { openIssues, prefilterScore, ruleReasons, toAiFacts, oppSummary, type OppMatchInput, type CandidateMatchInput } from "../src/lib/matching/features";
import { guardRankings, passRate, hasForbiddenTerm } from "../src/lib/matching/guard";
import { claudeReranker, DEFAULT_WEIGHTS } from "../src/lib/matching/rerank";
import { aiConfigured } from "../src/lib/ai/claude";

const useAi = process.argv.includes("--ai");

function verdictOf(c: CandidateMatchInput, o: OppMatchInput): Verdict {
  if (o.type === "JOB") return evaluateJob(c, o);
  if (o.type === "AGENCY_SERVICE") return evaluateAgencyService(c, o);
  return evaluateProgram(c, o);
}

async function main() {
  if (useAi && !aiConfigured()) {
    console.error("ANTHROPIC_API_KEY is not set; run without --ai or add the key to .env");
    process.exit(1);
  }
  let excludedViolations = 0;
  let topHits = 0;
  let topTotal = 0;
  let checked = 0;
  let dropped = 0;
  let forbiddenLeaks = 0;
  let notFirstViolations = 0;
  const rows = [];

  for (const k of CASES) {
    const scored = k.opportunities
      .map((o) => ({ o, v: verdictOf(k.candidate, o) }))
      .filter((x) => x.v.status !== "INELIGIBLE")
      .map((x) => ({ ...x, pre: prefilterScore(k.candidate, x.o, x.v).score }));
    let ranking = [...scored].sort((a, b) => b.pre - a.pre).map((x) => ({ id: x.o.id, score: x.pre, reasons: ruleReasons(k.candidate, x.o, x.v) }));
    let status = "RULES";

    if (useAi && scored.length) {
      const facts = toAiFacts(k.candidate);
      const out = await claudeReranker({
        direction: "TO_CANDIDATE",
        weights: DEFAULT_WEIGHTS,
        candidate: facts,
        items: scored.map((x) => ({ id: x.o.id, opportunity: oppSummary(x.o), ruleStatus: x.v.status, issues: openIssues(x.v), prefilterScore: x.pre })),
      });
      status = out.status;
      if (out.status === "OK") {
        const g = guardRankings(out.rankings, scored.map((x) => ({ id: x.o.id, facts, opp: x.o, openRuleCodes: openIssues(x.v).map((r) => r.code) })));
        checked += g.checked;
        dropped += g.dropped;
        // Guard가 놓친 차별 표현이 있는지 한 번 더 확인
        forbiddenLeaks += g.rankings.flatMap((r) => r.reasons).filter((r) => hasForbiddenTerm(`${r.ko} ${r.vi} ${r.en}`)).length;
        ranking = [...g.rankings].sort((a, b) => b.score - a.score).map((r) => ({ id: r.id, score: r.score, reasons: r.reasons }));
        if (g.notes.length) console.error(`[${k.id}] guard:`, g.notes.join("; "));
      } else console.error(`[${k.id}] AI ${out.status}: ${out.error}`);
    }

    const ids = ranking.map((r) => r.id);
    const violations = k.excluded.filter((id) => ids.includes(id));
    excludedViolations += violations.length;
    const top3 = ids.slice(0, 3);
    const hits = k.top.filter((id) => top3.includes(id)).length;
    topHits += hits;
    topTotal += k.top.length;
    const nf = (k.notFirst ?? []).filter((id) => ids[0] === id);
    notFirstViolations += nf.length;
    rows.push({ case: k.id, status, ranking: ranking.map((r) => `${r.id}:${r.score}`).join(" > "), top: `${hits}/${k.top.length}`, excludedViolations: violations, notFirstViolations: nf });
  }

  console.table(rows);
  const report = {
    mode: useAi ? "AI" : "RULES",
    cases: CASES.length,
    excludedViolations,
    top3HitRate: topTotal ? +(topHits / topTotal).toFixed(3) : 1,
    notFirstViolations,
    guard: useAi ? { checked, dropped, passRate: +passRate({ checked, dropped }).toFixed(3), forbiddenLeaks } : null,
  };
  console.log(JSON.stringify(report, null, 2));
  const ok = excludedViolations === 0 && notFirstViolations === 0 && (!useAi || (report.guard!.passRate >= 0.95 && forbiddenLeaks === 0));
  process.exit(ok ? 0 : 1);
}

main();
