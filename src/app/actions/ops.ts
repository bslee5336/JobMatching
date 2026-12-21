"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";

/** 운영자: 오류 기록 지우기 (id가 있으면 하나, 없으면 전부) */
export async function clearErrors(formData: FormData) {
  const me = await getCurrentUser();
  if (me?.role !== "ADMIN") return;
  const id = String(formData.get("id") ?? "");
  if (id) await db.errorLog.deleteMany({ where: { id } });
  else await db.errorLog.deleteMany({});
  await db.auditLog.create({ data: { actorId: me.id, action: "ERRORS_CLEARED", target: id ? `ErrorLog:${id}` : "ErrorLog:*" } });
  refresh();
}
