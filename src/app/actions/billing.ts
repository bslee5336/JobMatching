"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { currentOrgMember } from "@/lib/auth/org";
import { getCurrentUser } from "@/lib/auth/session";
import { adminIds, newInvoiceNumber } from "@/lib/billing";
import { BILLING_PERIODS, PAID_PLANS, billingCurrency, extendPlan, nextInvoiceStatuses, planPrice, type PaidPlan } from "@/lib/domain/billing";
import { notify, orgMemberIds } from "@/lib/notify";
import { orgNames } from "@/lib/notify/text";

// AD-07 정산: 청구서 발행 → 계좌이체 → 운영자 입금 확인. 결제사(PG) 연동은 하지 않는다.

export type BillingState = { error?: string; done?: boolean } | undefined;

const DUE_DAYS = 14;
const audit = (actorId: string, action: string, target: string, meta?: object) => db.auditLog.create({ data: { actorId, action, target, meta } });

const planSchema = z.object({
  plan: z.enum(PAID_PLANS),
  months: z.coerce.number().refine((m) => (BILLING_PERIODS as readonly number[]).includes(m)),
});

/** 기관: 요금제 신청 → 구독 청구서 발행 (발행된 구독 청구서는 한 번에 하나) */
export async function requestPlan(_prev: BillingState, formData: FormData): Promise<BillingState> {
  const me = await currentOrgMember();
  if (!me) return { error: "forbidden" };
  if (me.org.verifyStatus !== "VERIFIED") return { error: "notVerified" };
  const p = planSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: "invalid" };
  const open = await db.invoice.findFirst({ where: { orgId: me.org.id, kind: "SUBSCRIPTION", status: "ISSUED" }, select: { id: true } });
  if (open) return { error: "openInvoice" };
  const currency = billingCurrency(me.org.country);
  const inv = await db.invoice.create({
    data: {
      number: await newInvoiceNumber(),
      orgId: me.org.id,
      kind: "SUBSCRIPTION",
      plan: p.data.plan,
      months: p.data.months,
      amount: planPrice(p.data.plan, p.data.months, currency),
      currency,
      dueAt: new Date(Date.now() + DUE_DAYS * 86_400_000),
      createdById: me.user.id,
    },
  });
  await audit(me.user.id, "INVOICE_REQUESTED", `Invoice:${inv.id}`, { plan: p.data.plan, months: p.data.months });
  await notify(await orgMemberIds(me.org.id), "INVOICE_ISSUED", { title: inv.number }, "/org/billing");
  refresh();
  return { done: true };
}

/** 기관: 입금했다고 알림 (입금자명·메모) → 운영자에게 확인 요청 */
export async function reportPayment(_prev: BillingState, formData: FormData): Promise<BillingState> {
  const me = await currentOrgMember();
  if (!me) return { error: "forbidden" };
  const id = String(formData.get("id") ?? "");
  const payerNote = String(formData.get("payerNote") ?? "").trim().slice(0, 300);
  if (!payerNote) return { error: "payerNote" };
  const r = await db.invoice.updateMany({ where: { id, orgId: me.org.id, status: "ISSUED" }, data: { payerNote, reportedAt: new Date() } });
  if (r.count === 0) return { error: "invalid" };
  const inv = await db.invoice.findUniqueOrThrow({ where: { id }, select: { number: true } });
  await notify(await adminIds(), "INVOICE_REPORTED", { title: inv.number, org: orgNames(me.org) }, "/admin/billing");
  refresh();
  return { done: true };
}

/** 기관: 아직 입금하지 않은 구독 청구서 취소 */
export async function cancelInvoice(formData: FormData) {
  const me = await currentOrgMember();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  const inv = await db.invoice.findFirst({ where: { id, orgId: me.org.id } });
  if (!inv || !nextInvoiceStatuses(inv.status, "ORG", inv.kind).includes("VOID")) return;
  await db.invoice.updateMany({ where: { id, status: "ISSUED" }, data: { status: "VOID" } });
  await audit(me.user.id, "INVOICE_CANCELLED", `Invoice:${id}`);
  refresh();
}

async function requireAdminUser() {
  const u = await getCurrentUser();
  return u && u.role === "ADMIN" ? u : null;
}

/** 운영자: 입금 확인(PAID) 또는 취소(VOID). 구독이면 요금제 기간을 늘리고, 수수료면 묶인 수수료를 정리한다. */
export async function settleInvoice(formData: FormData) {
  const admin = await requireAdminUser();
  if (!admin) return;
  const id = String(formData.get("id") ?? "");
  const to = String(formData.get("to") ?? "");
  const inv = await db.invoice.findUnique({ where: { id }, include: { org: true } });
  if (!inv || !nextInvoiceStatuses(inv.status, "ADMIN", inv.kind).includes(to)) return;

  const ok = await db.$transaction(async (tx) => {
    const r = await tx.invoice.updateMany({ where: { id, status: "ISSUED" }, data: { status: to, ...(to === "PAID" ? { paidAt: new Date(), confirmedById: admin.id } : {}) } });
    if (r.count === 0) return false;
    if (to === "PAID" && inv.kind === "SUBSCRIPTION" && inv.plan && inv.months) {
      await tx.organization.update({ where: { id: inv.orgId }, data: extendPlan(inv.org, inv.plan as PaidPlan, inv.months) });
    }
    // 취소된 수수료 청구서의 수수료는 다시 청구할 수 있게 되돌린다
    if (to === "VOID" && inv.kind === "FEES") await tx.feeCharge.updateMany({ where: { invoiceId: id }, data: { status: "PENDING", invoiceId: null } });
    return true;
  });
  if (!ok) return;
  await audit(admin.id, `INVOICE_${to}`, `Invoice:${id}`, { amount: inv.amount, currency: inv.currency });
  if (to === "PAID") await notify(await orgMemberIds(inv.orgId), "INVOICE_PAID", { title: inv.number }, "/org/billing");
  refresh();
}

/** 운영자: 기관의 미청구 수수료(같은 통화)를 묶어 수수료 청구서 발행 */
export async function invoiceFees(formData: FormData) {
  const admin = await requireAdminUser();
  if (!admin) return;
  const orgId = String(formData.get("orgId") ?? "");
  const currency = String(formData.get("currency") ?? "");
  const fees = await db.feeCharge.findMany({ where: { orgId, currency, status: "PENDING" } });
  if (fees.length === 0) return;
  const number = await newInvoiceNumber();
  const inv = await db.$transaction(async (tx) => {
    const created = await tx.invoice.create({
      data: { number, orgId, kind: "FEES", amount: fees.reduce((s, f) => s + f.amount, 0), currency, dueAt: new Date(Date.now() + DUE_DAYS * 86_400_000), createdById: admin.id },
    });
    const r = await tx.feeCharge.updateMany({ where: { id: { in: fees.map((f) => f.id) }, status: "PENDING" }, data: { status: "INVOICED", invoiceId: created.id } });
    // 동시에 다른 요청이 일부를 가져갔으면 되돌린다
    if (r.count !== fees.length) throw new Error("fee set changed");
    return created;
  });
  await audit(admin.id, "INVOICE_FEES", `Invoice:${inv.id}`, { count: fees.length });
  await notify(await orgMemberIds(orgId), "INVOICE_ISSUED", { title: inv.number }, "/org/billing");
  refresh();
}

/** 운영자: 수수료 면제 (예: 채용 직후 취소, 계약상 제외) */
export async function waiveFee(formData: FormData) {
  const admin = await requireAdminUser();
  if (!admin) return;
  const id = String(formData.get("id") ?? "");
  const r = await db.feeCharge.updateMany({ where: { id, status: "PENDING" }, data: { status: "WAIVED" } });
  if (r.count) await audit(admin.id, "FEE_WAIVED", `FeeCharge:${id}`);
  refresh();
}
