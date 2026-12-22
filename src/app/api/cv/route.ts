import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { aiConfigured } from "@/lib/ai/claude";
import { finishRun, startRun } from "@/lib/ai/runs";
import { refreshCompleteness } from "@/lib/candidate";
import { cvToText } from "@/lib/cv";
import { CV_MAX_BYTES, CV_TEXT_MIN, planFill, ruleExtract, scrubCv, sniffCv } from "@/lib/domain/cv";
import { RESUME_KIND, safeTitle } from "@/lib/domain/documents";
import { removeDocumentFile, writeDocumentFile } from "@/lib/documents";
import { hasAiConsent } from "@/lib/matching/engine";
import { extractProfile, type Extraction } from "@/lib/matching/extract";
import { allow } from "@/lib/ratelimit";

const MIME = { png: "image/png", jpg: "image/jpeg", pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" } as const;

/**
 * 이력서 올리기 (후보자 본인): 글 뽑기 → 개인정보 지우기 → 구조화(AI 또는 규칙) → 프로필 빈 칸 채우기.
 * 추천 계산은 화면이 이어서 부른다(refreshMyMatches) — 어디까지 됐는지 보여 주려고 나눴다.
 */
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host || !URL.canParse(origin) || new URL(origin).host !== host) return Response.json({ error: "forbidden" }, { status: 403 });
  const user = await getCurrentUser();
  if (!user || user.role !== "CANDIDATE") return Response.json({ error: "forbidden" }, { status: 403 });
  const p = await db.candidateProfile.findUnique({ where: { userId: user.id }, include: { jobPreference: true, studyPreference: true, documents: { where: { kind: RESUME_KIND } } } });
  if (!p) return Response.json({ error: "forbidden" }, { status: 403 });
  if (!(await allow(`cv:${user.id}`, 10, 3600))) return Response.json({ error: "rate" }, { status: 429 });
  if (Number(req.headers.get("content-length") ?? "0") > CV_MAX_BYTES) return Response.json({ error: "tooLarge" }, { status: 413 });
  const body = Buffer.from(await req.arrayBuffer());
  if (body.length > CV_MAX_BYTES) return Response.json({ error: "tooLarge" }, { status: 413 });
  const kind = sniffCv(body.subarray(0, 8));
  const raw = kind ? await cvToText(kind, body) : null;
  if (raw === "busy") return Response.json({ error: "busy" }, { status: 503 });
  if (!kind || raw === null) return Response.json({ error: "format" }, { status: 415 });
  const text = scrubCv(raw.text, user.name, raw.ocr);
  if (text.replace(/\s/g, "").length < CV_TEXT_MIN) return Response.json({ error: "noText" }, { status: 422 });

  // AI에는 동의한 사람의, 개인정보를 지운 글만 보낸다. 쓸 수 없으면 낱말 규칙으로 찾는다
  let extraction: Extraction | null = null;
  let source: "AI" | "RULES" = "RULES";
  if (aiConfigured() && (await hasAiConsent(user.id))) {
    const run = await startRun("EXTRACT_PROFILE", p.id);
    const r = await extractProfile(text);
    await finishRun(run.id, { status: r.status, model: r.model, usage: r.usage, error: r.status === "OK" ? null : r.error });
    if (r.status === "OK") {
      extraction = r.extraction;
      source = "AI";
    }
  }
  extraction ??= ruleExtract(text);

  const { patch, filled, conflicts } = planFill(
    {
      skills: p.skills, experienceMonths: p.experienceMonths, highestEdu: p.highestEdu, goals: p.goals,
      jobCategories: p.jobPreference?.jobCategories ?? [], studyLevels: p.studyPreference?.levels ?? [], majors: p.studyPreference?.majors ?? [],
    },
    extraction,
  );
  let title = "resume";
  try {
    title = safeTitle(decodeURIComponent(req.headers.get("x-name") ?? ""));
  } catch {
    /* 잘못 인코딩된 이름은 기본값 */
  }
  const now = new Date();
  const file = await writeDocumentFile(p.id, { ext: kind }, body);
  const goals = patch.goals ?? p.goals;
  const extractionId = await db.$transaction(async (tx) => {
    // 이력서는 최근 것 하나만 둔다. 연락처가 들어 있어 기관 공유는 기본으로 꺼 둔다
    await tx.candidateDocument.deleteMany({ where: { candidateId: p.id, kind: RESUME_KIND } });
    await tx.candidateDocument.create({ data: { candidateId: p.id, kind: RESUME_KIND, title, file, mime: MIME[kind], size: body.length, shareWithOrgs: false, status: "FILED" } });
    await tx.candidateProfile.update({
      where: { id: p.id },
      data: {
        cvText: text, cvUploadedAt: now, goals,
        ...(patch.skills ? { skills: patch.skills } : {}),
        ...(patch.experienceMonths != null ? { experienceMonths: patch.experienceMonths } : {}),
        ...(patch.highestEdu ? { highestEdu: patch.highestEdu } : {}),
      },
    });
    if (patch.jobCategories || (goals.some((g) => g.startsWith("JOB_")) && !p.jobPreference?.workCountries.length)) {
      // 근무 국가를 고르지 않았으면 목표(한국·베트남 취업)에서 가져온다
      const workCountries = p.jobPreference?.workCountries.length ? p.jobPreference.workCountries : [...(goals.includes("JOB_KR") ? ["KR"] : []), ...(goals.includes("JOB_VN") ? ["VN"] : [])];
      const jobCategories = patch.jobCategories ?? p.jobPreference?.jobCategories ?? [];
      await tx.jobPreference.upsert({ where: { candidateId: p.id }, create: { candidateId: p.id, workCountries, jobCategories }, update: { workCountries, jobCategories } });
    }
    if (patch.studyLevels || patch.majors) {
      const v = { ...(patch.studyLevels ? { levels: patch.studyLevels } : {}), ...(patch.majors ? { majors: patch.majors } : {}) };
      await tx.studyPreference.upsert({ where: { candidateId: p.id }, create: { candidateId: p.id, levels: [], majors: [], regions: [], ...v }, update: v });
    }
    // 이미 적은 값과 다른 항목은 사용자가 고른다 (applyExtraction)
    const row = await tx.profileExtraction.create({ data: { candidateId: p.id, source: "CV", output: extraction, status: conflicts.length ? "PENDING" : "APPLIED" } });
    return row.id;
  });
  for (const d of p.documents) await removeDocumentFile(d.file);
  await refreshCompleteness(p.id);
  await db.auditLog.create({ data: { actorId: user.id, action: "CV_UPLOADED", target: `CandidateProfile:${p.id}`, meta: { source, ocr: raw.ocr, filled, conflicts } } });
  return Response.json({ source, filled, conflicts, extractionId, extraction });
}
