import "server-only";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { adminMustEnroll } from "./twoFactor";
import { getCurrentUser, type CurrentUser } from "./session";

export async function requireUser(lang: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  return user;
}

export async function requireAdmin(lang: string): Promise<CurrentUser> {
  const user = await requireUser(lang);
  if (user.role !== "ADMIN") redirect(`/${lang}/dashboard`);
  // 여권·잔고증명까지 볼 수 있는 계정이므로 2단계 로그인을 켠 뒤에만 운영 화면을 연다
  if (adminMustEnroll() && !(await db.user.findUnique({ where: { id: user.id }, select: { totpEnabledAt: true } }))?.totpEnabledAt) redirect(`/${lang}/account?setup=2fa`);
  return user;
}
