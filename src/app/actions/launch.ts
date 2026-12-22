"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { MODEL, aiConfigured, claude, describeError } from "@/lib/ai/claude";
import { isOneOf } from "@/lib/domain/catalog";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { MANUAL_ITEMS, setState } from "@/lib/launch";
import { mailConfigured, sendMail } from "@/lib/notify/mail";
import { allow } from "@/lib/ratelimit";

export type TestState = { ok?: "mail" | "ai"; error?: "forbidden" | "notConfigured" | "rate" | "failed"; detail?: string } | undefined;

/** 설정이 실제로 되는지 확인: 시험 메일은 누른 운영자에게만, AI는 모델 정보만 조회한다(요금 없음) */
export async function testConnection(_prev: TestState, fd: FormData): Promise<TestState> {
  const me = await getCurrentUser();
  if (me?.role !== "ADMIN") return { error: "forbidden" };
  const what = fd.get("what");
  if (what !== "mail" && what !== "ai") return { error: "forbidden" };
  if (!(await allow(`launchtest:${me.id}`, 20, 3600))) return { error: "rate" };
  if (what === "mail" ? !mailConfigured() : !aiConfigured()) return { error: "notConfigured" };
  try {
    if (what === "mail") {
      const t = (await getDictionary(me.locale)).launch;
      await sendMail(me.email, t.testSubject, t.testBody);
    } else await claude().models.retrieve(MODEL);
    return { ok: what };
  } catch (e) {
    // 메일 서버 응답에 계정 이름이 섞일 수 있어 짧게 자르고, 운영자 화면에만 보인다
    return { error: "failed", detail: (what === "ai" ? describeError(e) : e instanceof Error ? e.message : String(e)).slice(0, 200) };
  }
}

/** 사람이 확인해야 하는 항목(법무 검토 등)을 했다고 표시 */
export async function setManualItem(fd: FormData) {
  const me = await getCurrentUser();
  const key = fd.get("key");
  if (me?.role !== "ADMIN" || !isOneOf(MANUAL_ITEMS, key)) return;
  const done = fd.get("done") === "1";
  await setState(`manual:${key}`, { done, by: me.id });
  await db.auditLog.create({ data: { actorId: me.id, action: "LAUNCH_ITEM", target: `SystemState:${key}`, meta: { done } } });
  refresh();
}
