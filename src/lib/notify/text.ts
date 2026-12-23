// 알림 문구 — 종류(kind)와 값(params)으로 받는 사람의 언어에 맞춰 만든다 (인앱·이메일 공용, 순수 함수)
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { formatBoth } from "@/lib/domain/schedule";

export const NOTIFY_KINDS = [
  "APP_NEW",
  "APP_STATUS",
  "ENG_NEW",
  "ENG_STATUS",
  "PROXY_PENDING",
  "PROXY_CONFIRMED",
  "PROXY_DECLINED",
  "DELEGATION_GRANTED",
  "OFFER_NEW",
  "OFFER_ACCEPTED",
  "OFFER_DECLINED",
  "OFFER_MET",
  "OFFER_WITHDRAWN",
  "PARTNER_REQUEST",
  "PARTNER_ACTIVE",
  "PARTNER_DECLINED",
  "PARTNER_ENDED",
  "MESSAGE_NEW",
  "ORG_VERIFIED",
  "ORG_REJECTED",
  "INVOICE_ISSUED",
  "INVOICE_PAID",
  "INVOICE_REPORTED",
  "WORKER_CLAIMED",
  "LABOR_DELEGATED",
  "DEPLOY_UPDATE",
  "PATHWAY_NEXT",
  "GRAD_JOBS",
  "DOC_VERIFIED",
  "DOC_REJECTED",
  "SYSTEM_ALERT",
  "MOD_HOLD",
  "MOD_APPROVED",
  "MOD_REMOVED",
  "MOD_QUEUE",
  "REPORT_NEW",
  "REPORT_DONE",
  "SANCTION_ORG",
  "SANCTION_LIFTED",
  "SANCTION_WARN",
  "CHAT_ESCALATED",
  "CHAT_RESOLVED",
  "MEETING_PROPOSED",
  "MEETING_CONFIRMED",
  "MEETING_CONFIRMED_INTERP",
  "MEETING_DECLINED",
  "MEETING_CANCELLED",
  "MEETING_REMINDER",
  "SAVED_SEARCH_NEW",
  "COUNSELOR_ASSIGNED",
  "REVIEW_NEW",
  "REVIEW_HIDDEN",
  "MEMBER_JOINED",
  "GUARDIAN_APPROVED",
  "GUARDIAN_DECLINED",
  "GUARDIAN_QUEUE",
  "PASSWORD_CHANGED",
  "RESET_ISSUED",
  "RESET_QUEUE",
  "CANDIDATE_LEFT",
  "ORG_DOC_NEW",
  "ORG_DOC_REJECTED",
  "ORG_RESUBMITTED",
  "INVITE_NEW",
  "INVITE_DECLINED",
  "OWNER_RECEIVED",
  "EMAIL_CHANGED",
  "EMAIL_QUEUE",
  "ORG_NAME_QUEUE",
  "ORG_NAME_APPROVED",
  "ORG_NAME_REJECTED",
  "MATCH_NEW",
  "MATCH_ORG_NEW",
  "OPP_CLOSED",
  "BOOKMARK_CLOSING",
  "TWO_FACTOR_ON",
  "TWO_FACTOR_OFF",
  "RECOVERY_USED",
  "INQUIRY_NEW",
  "FEEDBACK_NEW",
  "FEEDBACK_REPLY",
  "WEEKLY_REPORT",
  "SIGNUP_SPIKE",
  "LEADS_NEW",
  "LEAD_JOINED",
  "LEAD_DRAFT",
] as const;
export type NotifyKind = (typeof NOTIFY_KINDS)[number];

/** params: title(기회 제목), org(상대 기관명 — 언어별), status(상태 코드) */
/** at: 일정 시각(ISO) — 받는 사람 언어로 한국·베트남 시간을 함께 쓴다, n: 개수 */
export type NotifyParams = { title?: string; org?: { ko: string; vi?: string | null; en?: string | null }; status?: string; note?: string; at?: string; n?: number };

export const orgNames = (o: { nameKo: string; nameVi: string | null; nameEn: string | null }) => ({ ko: o.nameKo, vi: o.nameVi, en: o.nameEn });

export function notificationText(dict: Dictionary, lang: string, kind: string, params: NotifyParams) {
  const t = dict.notif.kinds as Record<string, string>;
  const e = dict.enums;
  const status = params.status
    ? ((e.appStatus as Record<string, string>)[params.status] ??
      (e.engStatus as Record<string, string>)[params.status] ??
      (e.deployStep as Record<string, string>)[params.status] ??
      params.status)
    : "";
  const o = params.org;
  const org = o ? ((lang === "vi" && o.vi) || (lang === "en" && o.en) || o.ko) : "";
  const at = params.at ? formatBoth(new Date(params.at), lang) : "";
  return fill(t[kind] ?? kind, { title: params.title ?? "", org, status, note: params.note ?? "", at, n: params.n ?? "" });
}
