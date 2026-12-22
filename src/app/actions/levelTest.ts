"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { currentCandidate } from "@/lib/auth/org";
import { refreshCompleteness } from "@/lib/candidate";
import { BANK, itemOf } from "@/lib/leveltest/bank";
import { GRACE_MS, INTERNAL_TEST, TEST_MINUTES, drawItems, grade, nextAttemptAt } from "@/lib/domain/levelTest";
import { defaultLocale, isLocale } from "@/lib/i18n/config";

// 자체 한국어 레벨 테스트 (CA-04). 채점은 서버에서만 한다.

const page = (fd: FormData) => {
  const l = String(fd.get("lang") ?? "");
  return `/${isLocale(l) ? l : defaultLocale}/level-test`;
};

/** 마감이 지난 진행 중 시험을 닫는다 */
async function closeOverdue(candidateId: string) {
  await db.levelTest.updateMany({ where: { candidateId, status: "IN_PROGRESS", deadline: { lt: new Date(Date.now() - GRACE_MS) } }, data: { status: "EXPIRED", finishedAt: new Date() } });
}

export async function startLevelTest(fd: FormData) {
  const me = await currentCandidate();
  if (!me) return;
  const candidateId = me.profile.id;
  await closeOverdue(candidateId);
  // 두 번 눌러도 시험이 하나만 생기도록 후보자 단위로 잠근다
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "CandidateProfile" WHERE "id" = ${candidateId} FOR UPDATE`;
    const last = await tx.levelTest.findFirst({ where: { candidateId }, orderBy: { startedAt: "desc" } });
    if (last?.status === "IN_PROGRESS" || nextAttemptAt(last)) return;
    const now = new Date();
    await tx.levelTest.create({ data: { candidateId, items: drawItems(BANK, last?.items ?? []), startedAt: now, deadline: new Date(now.getTime() + TEST_MINUTES * 60_000) } });
  });
  redirect(page(fd));
}

export async function submitLevelTest(fd: FormData) {
  const me = await currentCandidate();
  if (!me) return;
  const candidateId = me.profile.id;
  await closeOverdue(candidateId);
  const test = await db.levelTest.findFirst({ where: { id: String(fd.get("id") ?? ""), candidateId, status: "IN_PROGRESS" } });
  if (test) {
    const items = test.items.map(itemOf).filter((i) => i !== null);
    const answers: Record<string, number> = {};
    for (const it of items) {
      const v = fd.get(`q-${it.id}`);
      if (typeof v === "string" && /^[0-3]$/.test(v)) answers[it.id] = Number(v);
    }
    const { correct, level } = grade(test.id, items, answers);
    const now = new Date();
    const saved = await db.$transaction(async (tx) => {
      const r = await tx.levelTest.updateMany({ where: { id: test.id, status: "IN_PROGRESS" }, data: { status: "DONE", answers, correct, level, finishedAt: now } });
      if (r.count === 0) return false;
      // 어학 성적에는 최근 결과 하나만 (참고용, TOPIK과 따로)
      await tx.languageScore.deleteMany({ where: { candidateId, test: INTERNAL_TEST } });
      if (level > 0) await tx.languageScore.create({ data: { candidateId, test: INTERNAL_TEST, level, takenAt: now } });
      return true;
    });
    // 추천은 TOPIK·IELTS만 쓰므로 다시 계산하지 않는다
    if (saved) await refreshCompleteness(candidateId);
  }
  redirect(page(fd));
}
