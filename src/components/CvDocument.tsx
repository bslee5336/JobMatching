import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Locale } from "@/lib/i18n/config";
import type { CandidateProfileFull } from "@/lib/candidate";
import { INTERNAL_TEST } from "@/lib/domain/levelTest";
import { ageOf, date, fill, money } from "@/lib/format";

type Person = { name: string; email: string };

/** 프로필로 만든 이력서 (인쇄·PDF 저장용 한 장). 항목 이름은 화면 언어로, 직접 쓴 글은 쓴 그대로 */
export function CvDocument({ p, person, showContact, showAge = true, lang, dict }: { p: CandidateProfileFull; person: Person; showContact: boolean; showAge?: boolean; lang: Locale; dict: Dictionary }) {
  const t = dict.cvDoc;
  const f = dict.profile.fields;
  const e = dict.enums;
  const lab = (o: Record<string, string>, xs: string[] | undefined) => (xs ?? []).map((x) => o[x] ?? x).join(", ");
  const job = p.jobPreference;
  const study = p.studyPreference;
  const age = showAge ? ageOf(p.birthDate) : null;
  const ok = ` (${dict.docs.verifiedBadge})`;
  const tests = p.languageScores.filter((s) => s.test !== INTERNAL_TEST && s.verified !== "REJECTED");
  const wantsJob = p.goals.some((g) => g.startsWith("JOB_"));
  const wantsStudy = p.goals.some((g) => g.startsWith("STUDY_"));
  return (
    <article className="rounded-2xl border bg-white p-8 text-sm leading-relaxed text-slate-800 shadow-card sm:p-12 print:rounded-none print:border-0 print:p-0 print:shadow-none">
      <header className="border-b-2 border-slate-900 pb-5">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">{person.name}</h1>
        <p className="mt-2 text-slate-600">
          {[age !== null && fill(dict.orgApps.age, { age }), p.residence, showContact && person.email, showContact && p.phone].filter(Boolean).join(" · ")}
        </p>
        {p.goals.length > 0 && <p className="mt-1 font-medium text-slate-800">{lab(e.goal, p.goals)}</p>}
      </header>
      {p.summary && (
        <Part title={dict.profile.fields.summary}>
          <p className="whitespace-pre-line" lang={p.summaryLang ?? undefined}>
            {p.summary}
          </p>
        </Part>
      )}
      <Part title={dict.profile.sections.education}>
        <Row label={f.highestEdu} value={p.highestEdu && `${e.edu[p.highestEdu as keyof typeof e.edu]}${p.eduVerifiedAt ? ok : ""}`} />
        <Row label={t.experience} value={p.experienceMonths != null && `${fill(t.duration, { y: Math.floor(p.experienceMonths / 12), m: p.experienceMonths % 12 })}${p.expVerifiedAt ? ok : ""}`} />
        <Row label={f.skills} value={p.skills.join(", ")} />
        <Row label={dict.profile.sections.krGrad} value={p.krGradUniversity && [p.krGradUniversity, p.krGradLevel && e.edu[p.krGradLevel as keyof typeof e.edu], p.krGradDate].filter(Boolean).join(" · ")} />
      </Part>
      {tests.length > 0 && (
        <Part title={dict.profile.sections.language}>
          {tests.map((s) => (
            <Row key={s.id} label={e.langTest[s.test as keyof typeof e.langTest] ?? s.test} value={`${s.level ?? s.score} · ${date(s.takenAt, lang)}${s.verified === "VERIFIED" ? ok : ""}`} />
          ))}
        </Part>
      )}
      {wantsJob && job && (
        <Part title={dict.profile.sections.job}>
          <Row label={f.jobCategories} value={lab(e.jobCategory, job.jobCategories)} />
          <Row label={f.workCountries} value={lab(dict.countries, job.workCountries)} />
          <Row label={f.minSalary} value={job.minSalary && job.salaryCurrency && money(job.minSalary, job.salaryCurrency, lang)} />
          <Row label={f.currentVisa} value={job.currentVisa} />
        </Part>
      )}
      {wantsStudy && study && (
        <Part title={dict.profile.sections.study}>
          <Row label={f.studyLevels} value={lab(e.studyLevel, study.levels)} />
          <Row label={f.majors} value={study.majors.join(", ")} />
          <Row label={f.intake} value={study.intake} />
          <Row label={f.gpa} value={study.gpa?.toString()} />
        </Part>
      )}
      <p className="mt-8 border-t pt-3 text-xs text-slate-400">{fill(t.made, { date: date(new Date(), lang) })}</p>
    </article>
  );
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 break-inside-avoid">
      <h2 className="mb-2 text-xs font-bold tracking-wider text-slate-500 uppercase">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, value }: { label: string; value: string | number | null | false | undefined }) {
  if (!value) return null;
  return (
    <div className="flex gap-4 py-1">
      <span className="w-40 shrink-0 text-slate-500">{label}</span>
      <span className="min-w-0 flex-1 break-words">{value}</span>
    </div>
  );
}
