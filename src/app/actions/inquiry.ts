"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { adminIds } from "@/lib/billing";
import { defaultLocale, isLocale } from "@/lib/i18n/config";
import { notify } from "@/lib/notify";
import { allow, clientIp } from "@/lib/ratelimit";

export type InquiryState = { ok?: boolean; error?: "invalid" | "consent" | "rate" } | undefined;

const Input = z.object({
  orgType: z.enum(["COMPANY", "STUDY_AGENCY", "UNIVERSITY", "LABOR_AGENT"]),
  orgName: z.string().trim().min(1).max(200),
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().email().max(200),
  phone: z.string().trim().max(40),
  message: z.string().trim().min(5).max(3000),
  lang: z.string(),
});

/** 기관 도입 문의 (로그인 없이) */
export async function sendInquiry(_prev: InquiryState, fd: FormData): Promise<InquiryState> {
  // 사람 눈에 보이지 않는 칸을 채운 자동 프로그램에는 받은 척만 한다
  if (String(fd.get("website") ?? "") !== "") return { ok: true };
  const p = Input.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "invalid" };
  if (fd.get("consent") !== "on") return { error: "consent" };
  if (!(await allow(`inquiry:ip:${clientIp(await headers())}`, 5, 3600)) || !(await allow("inquiry:all", 200, 86400))) return { error: "rate" };
  const { lang, phone, ...d } = p.data;
  await db.inquiry.create({ data: { ...d, phone: phone || null, locale: isLocale(lang) ? lang : defaultLocale } });
  await notify(await adminIds(), "INQUIRY_NEW", { title: d.orgName }, "/admin/inquiries");
  return { ok: true };
}

export async function updateInquiry(fd: FormData) {
  const me = await getCurrentUser();
  if (me?.role !== "ADMIN") return;
  const id = String(fd.get("id") ?? "");
  const status = String(fd.get("status") ?? "");
  if (!["NEW", "CONTACTED", "CLOSED"].includes(status)) return;
  const r = await db.inquiry.updateMany({ where: { id }, data: { status, note: String(fd.get("note") ?? "").trim().slice(0, 1000) || null, handledById: me.id } });
  if (r.count > 0) await db.auditLog.create({ data: { actorId: me.id, action: `INQUIRY_${status}`, target: `Inquiry:${id}` } });
  refresh();
}
