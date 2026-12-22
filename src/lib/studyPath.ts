import "server-only";
import { db } from "@/lib/db";
import { toCandidateFacts, type CandidateProfileFull } from "@/lib/candidate";
import { readAll } from "@/lib/pages";
import { openNow } from "@/lib/publicWhere";
import { orgName } from "@/lib/opportunities";
import { policy } from "@/lib/rules";
import { planStudyPath, type PlanProgram, type StudyPlan } from "@/lib/domain/pathplan";

// AI-08 진학 경로: 공개 학위·어학과정과 Pathway 패키지를 읽어 순수 함수로 경로를 만든다 (AI 호출 없음)
export async function studyPlanFor(profile: CandidateProfileFull, locale: string, lang: string) {
  const where = openNow(); // 마감이 지난 과정은 경로에 넣지 않는다
  const [programs, pathways] = await Promise.all([
    readAll((q) =>
      db.universityProgram.findMany({
        ...q,
        where,
        include: { org: { select: { nameKo: true, nameVi: true, nameEn: true } } },
      }),
    ),
    db.pathway.findMany({ where: { status: "OPEN", org: { verifyStatus: "VERIFIED" } }, select: { id: true, title: true, langProgramId: true, degreeProgramId: true, minTopik: true } }),
  ]);
  const items: PlanProgram[] = programs.map((p) => ({
    id: p.id,
    title: p.title,
    orgId: p.orgId,
    orgName: orgName(p.org, lang),
    level: p.level,
    major: p.major,
    intake: p.intake,
    tuitionKrwPerSem: p.tuitionKrwPerSem,
    minEdu: p.minEdu,
    minTopik: p.minTopik,
    minIelts: p.minIelts,
    minGpa: p.minGpa,
    minFundsUsd: p.minFundsUsd,
  }));
  const facts = toCandidateFacts(profile, locale);
  return { facts, plan: planStudyPath(facts, items, pathways, policy()) };
}

/** 챗봇 도구 결과용 요약 (링크 포함, 개인정보 없음) */
export function planForAi(plan: StudyPlan, baseUrl: string, locale: string) {
  const url = (id: string) => `${baseUrl}/${locale}/opportunities/programs/${id}`;
  const p = (x: PlanProgram) => ({ title: x.title, school: x.orgName, level: x.level, intake: x.intake ?? null, url: url(x.id) });
  return {
    note: "Estimated terms are a rough guide from the platform's settings, not a promise of admission or a visa.",
    applyNow: plan.direct.map((r) => ({ ...p(r.program), status: r.status, toImprove: r.steps.map((s) => ({ rule: s.code, ...s.params })) })),
    viaLanguageCourse: plan.viaLanguage.map((r) => ({
      degree: p(r.program),
      topikNow: r.currentTopik,
      topikTarget: r.targetTopik,
      estimatedTerms: r.estTerms,
      estimatedMonths: r.estMonths,
      languageCourses: r.options.map((o) => ({ kind: o.kind, title: o.title, school: o.orgName, url: url(o.programId) })),
      alsoNeeded: r.steps.map((s) => ({ rule: s.code, ...s.params })),
    })),
    notPossibleNow: plan.blocked.map((r) => ({ ...p(r.program), because: r.steps.map((s) => ({ rule: s.code, ...s.params })) })),
  };
}
