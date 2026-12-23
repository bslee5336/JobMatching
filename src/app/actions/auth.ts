"use server";

import { headers } from "next/headers";
import { allow, clientIp } from "@/lib/ratelimit";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { startChallenge } from "@/lib/auth/twoFactor";
import { checkSignup, claimSignup, newTicket, watchSpike, type GuardError } from "@/lib/auth/signupGuard";
import { createSession, deleteSession } from "@/lib/auth/session";
import { defaultLocale, isLocale, type Locale } from "@/lib/i18n/config";
import { leadByToken, orgTypeOfLead } from "@/lib/leads/public";
import { notify } from "@/lib/notify";
import { adminIds } from "@/lib/billing";

export type AuthErrorKey = "invalid" | "credentials" | "emailTaken" | "consent" | "licenseRequired" | "rate" | "suspended" | GuardError;
/** ticket: 표가 만료됐거나 이미 쓰였을 때 새로 주는 표 (쓴 내용을 두고 다시 누를 수 있게) */
export type AuthState = { error?: AuthErrorKey; ticket?: string } | undefined;

const CONSENT_VERSION = "2026-12";
const ORG_TYPES = ["COMPANY", "STUDY_AGENCY", "UNIVERSITY", "LABOR_AGENT"] as const;

function langOf(formData: FormData): Locale {
  const lang = String(formData.get("lang") ?? "");
  return isLocale(lang) ? lang : defaultLocale;
}

const baseSchema = z.object({
  role: z.enum(["CANDIDATE", ...ORG_TYPES]),
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(8).max(200),
});

const orgSchema = z.object({
  orgNameKo: z.string().trim().min(1).max(200),
  orgNameLocal: z.string().trim().max(200).optional(),
  country: z.enum(["KR", "VN"]),
  region: z.string().trim().min(1).max(100),
  bizRegNo: z.string().trim().min(3).max(50),
  agencyLicenseNo: z.string().trim().max(50).optional(),
});

export async function signup(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const lang = langOf(formData);
  const raw = Object.fromEntries(formData);

  const ip = clientIp(await headers());
  const guard = await checkSignup(formData, ip);
  if ("error" in guard) return { error: guard.error, ticket: newTicket() };

  if (raw.consentPrivacy !== "on" || raw.consentCrossBorder !== "on") return { error: "consent" };

  const base = baseSchema.safeParse(raw);
  if (!base.success) return { error: "invalid" };
  const { role, name, email, password } = base.data;

  let org: z.infer<typeof orgSchema> | null = null;
  if (role !== "CANDIDATE") {
    const parsed = orgSchema.safeParse({
      ...raw,
      orgNameLocal: raw.orgNameLocal || undefined,
      agencyLicenseNo: raw.agencyLicenseNo || undefined,
    });
    if (!parsed.success) return { error: "invalid" };
    if ((role === "STUDY_AGENCY" || role === "LABOR_AGENT") && !parsed.data.agencyLicenseNo) {
      return { error: "licenseRequired" };
    }
    org = parsed.data;
  }

  if (await db.user.findUnique({ where: { email }, select: { id: true } })) return { error: "emailTaken" };
  const denied = await claimSignup(guard.nonce, ip, org !== null);
  if (denied) return { error: denied.error, ticket: newTicket() };

  // 운영자가 보낸 등록 요청 링크로 왔고 기관 유형이 맞으면 그 항목과 연결한다. 기관 심사는 똑같이 받는다
  const found = org ? await leadByToken(typeof raw.lead === "string" ? raw.lead : undefined) : null;
  const lead = found && orgTypeOfLead(found.kind) === role ? found : null;

  const passwordHash = await hashPassword(password);
  const user = await db.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        email,
        passwordHash,
        name,
        role: role === "CANDIDATE" ? "CANDIDATE" : "ORG_MEMBER",
        locale: lang,
        consents: {
          create: [
            { kind: "PRIVACY", version: CONSENT_VERSION },
            { kind: "CROSS_BORDER", version: CONSENT_VERSION },
          ],
        },
      },
    });

    if (role === "CANDIDATE") {
      await tx.candidateProfile.create({ data: { userId: created.id } });
    } else if (org) {
      const local = org.orgNameLocal;
      const newOrg = await tx.organization.create({
        data: {
          type: role,
          nameKo: org.orgNameKo,
          nameVi: org.country === "VN" ? local : undefined,
          nameEn: org.country === "KR" ? local : undefined,
          country: org.country,
          region: org.region,
          bizRegNo: org.bizRegNo,
          agencyLicenseNo: org.agencyLicenseNo,
          members: { create: { userId: created.id, role: "OWNER" } },
          ieqasCertified: lead?.kind === "UNIVERSITY" ? lead.ieqasDegree || lead.ieqasLang : undefined,
        },
      });
      if (lead) {
        // 공고는 연결만 하고 상태를 두어, 운영자가 이어서 그 기관 계정에 초안을 만들 수 있게 한다
        await tx.externalLead.updateMany({
          where: { id: lead.id, orgId: null },
          data: { orgId: newOrg.id, inviteTokenHash: null, inviteExpiresAt: null, ...(lead.kind === "JOB" ? {} : { status: "JOINED" }) },
        });
      }
    }
    return created;
  });

  if (lead) await notify(await adminIds(), "LEAD_JOINED", { title: org?.orgNameKo ?? lead.title }, "/admin/orgs");
  await watchSpike();
  await createSession(user.id);
  redirect(`/${lang}/dashboard`);
}

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

export async function login(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const lang = langOf(formData);
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "invalid" };

  // 비밀번호 대입 막기: 계정별 15분 10회, IP별 15분 50회
  const ip = clientIp(await headers());
  const email = parsed.data.email.toLowerCase();
  if (!(await allow(`login:u:${email}`, 10, 900)) || !(await allow(`login:ip:${ip}`, 50, 900))) return { error: "rate" };

  const user = await db.user.findUnique({ where: { email: parsed.data.email } });
  if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) return { error: "credentials" };
  // 비밀번호가 맞을 때만 정지 사실을 알린다 (계정 상태를 남에게 흘리지 않게)
  if (user.status === "SUSPENDED") return { error: "suspended" };
  if (user.status !== "ACTIVE") return { error: "credentials" };
  // 2단계 로그인을 켠 계정은 코드까지 맞아야 세션을 만든다
  if (user.totpEnabledAt) {
    await startChallenge(user.id);
    redirect(`/${lang}/login/verify`);
  }

  await createSession(user.id);
  redirect(`/${lang}/dashboard`);
}

export async function logout(formData: FormData) {
  await deleteSession();
  redirect(`/${langOf(formData)}`);
}
