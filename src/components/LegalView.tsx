import type { LegalDoc } from "@/content/legal";
import { LEGAL_VERSION } from "@/content/legal";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { PageHeader } from "./PageHeader";
import { Alert } from "./form";
import { Card } from "./ui";

export function LegalView({ doc, dict }: { doc: LegalDoc; dict: Dictionary }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <PageHeader title={doc.title} subtitle={doc.intro} />
      <Alert tone="info">{fill(dict.account.legalDraft, { date: LEGAL_VERSION })}</Alert>
      <Card className="mt-5 space-y-7 p-6 sm:p-8">
        {doc.sections.map((s) => (
          <section key={s.h}>
            <h2 className="font-semibold text-slate-900">{s.h}</h2>
            <div className="mt-2 space-y-2 text-sm leading-7 text-slate-700">
              {s.p.map((x) => (
                <p key={x}>{x}</p>
              ))}
            </div>
          </section>
        ))}
      </Card>
    </div>
  );
}
