"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { getCurrentUser } from "@/lib/auth/session";
import { verifyPassword } from "@/lib/auth/password";
import { adminIds } from "@/lib/billing";
import { RESET_QUEUE_MS } from "@/lib/domain/account";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { notify } from "@/lib/notify";
import { mailConfigured, sendMail } from "@/lib/notify/mail";
import { allow, clientIp } from "@/lib/ratelimit";
import { appUrl, hashToken, newToken } from "@/lib/tokens";

// 로그인 이메일 변경: 비밀번호 확인 → 새 주소로 보낸 링크 확인 (메일이 없으면 운영자 확인)

export type EmailState = { error?: "forbidden" | "invalid" | "same" | "taken" | "current" | "rate" | "expired"; ok?: "mailed" | "queued" | "done" } | undefined;

const LINK_MS = 24 * 3600_000;

export async function requestEmailChange(_prev: EmailState, fd: FormData): Promise<EmailState> {
  const me = await getCurrentUser();
  if (!me) return { error: "forbidden" };
  const email = z.string().trim().toLowerCase().email().max(200).safeParse(fd.get("email"));
  if (!email.success || email.data.endsWith("@deleted.invalid")) return { error: "invalid" };
  if (email.data === me.email.toLowerCase()) return { error: "same" };
  if (!(await allow(`pw:${me.id}`, 10, 900))) return { error: "rate" };
  const u = await db.user.findUniqueOrThrow({ where: { id: me.id }, select: { passwordHash: true } });
  if (!(await verifyPassword(String(fd.get("password") ?? ""), u.passwordHash))) return { error: "current" };
  if (!(await allow(`email:${me.id}`, 5, 86400))) return { error: "rate" };
  if (await db.user.findUnique({ where: { email: email.data }, select: { id: true } })) return { error: "taken" };

  // 마지막 요청 하나만 유효
  await db.emailChange.deleteMany({ where: { userId: me.id, doneAt: null } });
  await db.auditLog.create({ data: { actorId: me.id, action: "EMAIL_CHANGE_REQUESTED", target: `User:${me.id}` } });
  if (mailConfigured()) {
    const token = newToken();
    const row = await db.emailChange.create({ data: { userId: me.id, newEmail: email.data, via: "MAIL", tokenHash: hashToken(token), expiresAt: new Date(Date.now() + LINK_MS) } });
    const d = (await getDictionary(me.locale)).emailChange;
    try {
      await sendMail(email.data, d.mailSubject, fill(d.mailBody, { name: me.name, link: `${appUrl()}/${me.locale}/confirm-email?t=${token}` }));
      refresh();
      return { ok: "mailed" };
    } catch (e) {
      console.error("[email] mail failed", e instanceof Error ? e.message : e);
      await db.emailChange.delete({ where: { id: row.id } });
    }
  }
  if (me.role === "ADMIN") return { error: "forbidden" }; // 운영자 계정은 메일로만
  await db.emailChange.create({ data: { userId: me.id, newEmail: email.data, via: "ADMIN", expiresAt: new Date(Date.now() + RESET_QUEUE_MS) } });
  await notify(await adminIds(), "EMAIL_QUEUE", { title: me.name }, "/admin/accounts");
  refresh();
  return { ok: "queued" };
}

export async function cancelEmailChange() {
  const me = await getCurrentUser();
  if (!me) return;
  await db.emailChange.deleteMany({ where: { userId: me.id, doneAt: null } });
  refresh();
}

/** 실제로 바꾼다. 다른 기기는 로그아웃하고, 옛 주소로 받은 비밀번호 재설정 링크는 무효로 한다 */
async function apply(row: { id: string; userId: string; newEmail: string }, actorId: string, note?: string): Promise<"done" | "taken" | "expired"> {
  const old = await db.user.findUniqueOrThrow({ where: { id: row.userId }, select: { email: true, name: true, locale: true, status: true } });
  if (old.status !== "ACTIVE") return "expired";
  try {
    const ok = await db.$transaction(async (tx) => {
      const r = await tx.emailChange.updateMany({ where: { id: row.id, doneAt: null, expiresAt: { gt: new Date() } }, data: { doneAt: new Date(), tokenHash: null } });
      if (r.count === 0) return false;
      await tx.user.update({ where: { id: row.userId }, data: { email: row.newEmail } });
      await tx.session.deleteMany({ where: { userId: row.userId } });
      await tx.passwordReset.deleteMany({ where: { userId: row.userId, usedAt: null } });
      await tx.auditLog.create({ data: { actorId, action: "EMAIL_CHANGED", target: `User:${row.userId}`, meta: note ? { note } : undefined } });
      return true;
    });
    if (!ok) return "expired";
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return "taken";
    throw e;
  }
  await notify([row.userId], "EMAIL_CHANGED", {}, "/account");
  // 본인이 한 일이 아닐 때 알 수 있도록 옛 주소에도 알린다
  if (mailConfigured()) {
    const d = (await getDictionary(old.locale)).emailChange;
    await sendMail(old.email, d.oldSubject, fill(d.oldBody, { name: old.name })).catch((e) => console.error("[email] old address", e instanceof Error ? e.message : e));
  }
  return "done";
}

/** 새 주소로 받은 링크에서 확인 버튼을 누름 (메일 검사 프로그램이 링크만 열어서는 바뀌지 않는다) */
export async function confirmEmailChange(_prev: EmailState, fd: FormData): Promise<EmailState> {
  if (!(await allow(`emailuse:ip:${clientIp(await headers())}`, 20, 3600))) return { error: "rate" };
  const token = String(fd.get("t") ?? "");
  const row = token.length >= 20 ? await db.emailChange.findUnique({ where: { tokenHash: hashToken(token) } }) : null;
  if (!row) return { error: "expired" };
  const r = await apply(row, row.userId);
  return r === "done" ? { ok: "done" } : { error: r };
}

/** 운영자: 본인과 새 주소를 확인한 뒤 바꾸거나 거절한다 */
export async function decideEmailChange(_prev: EmailState, fd: FormData): Promise<EmailState> {
  const me = await getCurrentUser();
  if (me?.role !== "ADMIN") return { error: "forbidden" };
  const row = await db.emailChange.findUnique({ where: { id: String(fd.get("id") ?? "") }, include: { user: { select: { role: true } } } });
  if (!row || row.via !== "ADMIN" || row.doneAt || row.user.role === "ADMIN") return { error: "expired" };
  if (fd.get("decision") === "REJECT") {
    await db.emailChange.delete({ where: { id: row.id } });
    await db.auditLog.create({ data: { actorId: me.id, action: "EMAIL_CHANGE_REJECTED", target: `User:${row.userId}` } });
    refresh();
    return undefined;
  }
  const note = String(fd.get("note") ?? "").trim().slice(0, 300);
  if (note.length < 2) return { error: "invalid" };
  const r = await apply(row, me.id, note);
  if (r !== "done") return { error: r };
  refresh();
  return { ok: "done" };
}
