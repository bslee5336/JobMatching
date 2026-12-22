import { db } from "@/lib/db";
import { revokeGuardianConsent } from "@/app/actions/guardian";
import { isMinor } from "@/lib/domain/trust";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { date } from "@/lib/format";
import { GuardianRequestForm } from "./GuardianForms";
import { FormSection } from "./form";
import { Pill, statusTone } from "./Pill";

/** 프로필: 만 18세 미만이면 보호자 동의 (CA-10) */
export async function GuardianSection({ candidateId, birthDate, lang, dict }: { candidateId: string; birthDate: Date | null; lang: Locale; dict: Dictionary }) {
  if (!isMinor(birthDate)) return null;
  const t = dict.guardian;
  const latest = await db.guardianConsent.findFirst({ where: { candidateId, status: { in: ["PENDING", "APPROVED", "DECLINED"] } }, orderBy: { createdAt: "desc" } });
  return (
    <div id="guardian" className="scroll-mt-24">
      <FormSection title={t.title}>
        <p className="mb-4 text-sm text-slate-600">{t.help}</p>
        {latest && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm">
            <span>
              {latest.guardianName} · {latest.guardianEmail} · {date(latest.createdAt, lang)}
            </span>
            <span className="flex items-center gap-3">
              <Pill tone={statusTone(latest.status === "APPROVED" ? "ACCEPTED" : latest.status)}>{t.status[latest.status as keyof typeof t.status]}</Pill>
              {(latest.status === "PENDING" || latest.status === "APPROVED") && (
                <form action={revokeGuardianConsent}>
                  <input type="hidden" name="id" value={latest.id} />
                  <button className="text-xs text-red-600 hover:underline">{latest.status === "PENDING" ? t.cancelRequest : t.revoke}</button>
                </form>
              )}
            </span>
          </div>
        )}
        {latest?.status !== "APPROVED" && <GuardianRequestForm dict={dict} />}
      </FormSection>
    </div>
  );
}
