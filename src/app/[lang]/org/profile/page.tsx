import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { orgRole, requireOrg } from "@/lib/auth/org";
import { fill } from "@/lib/format";
import { nameNeedsApproval } from "@/lib/domain/orgProfile";
import { removeLogo } from "@/app/actions/orgProfile";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { LogoUpload, OrgProfileForm } from "@/components/OrgProfileForms";
import { OrgLogo } from "@/components/OrgLogo";
import { Alert, FormSection } from "@/components/form";
import { PageHeader, PageSkeleton } from "@/components/PageHeader";
import { btn } from "@/components/ui";

export default async function OrgProfilePage({ params }: PageProps<"/[lang]/org/profile">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.orgProfile.title} subtitle={dict.orgProfile.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Edit lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Edit({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { user, org } = await requireOrg(lang);
  const t = dict.orgProfile;
  const verified = org.verifyStatus === "VERIFIED";
  if ((await orgRole(user.id, org.id)) !== "OWNER") return <Alert tone="info">{t.ownerOnly}</Alert>;
  return (
    <div className="space-y-5">
      {verified ? (
        <Link href={`/${lang}/orgs/${org.id}`} className={`${btn.base} ${btn.secondary} ${btn.md}`}>
          {t.viewPublic}
        </Link>
      ) : (
        <Alert tone="info">{t.notPublicYet}</Alert>
      )}
      <FormSection title={t.logo}>
        <div className="flex flex-wrap items-start gap-4">
          {verified && <OrgLogo org={org} size="size-20" />}
          <div className="space-y-2">
            <LogoUpload dict={dict} />
            {org.logoFile && (
              <form action={removeLogo}>
                <button className="text-xs font-medium text-red-600 hover:underline">{t.logoRemove}</button>
              </form>
            )}
          </div>
        </div>
      </FormSection>
      <FormSection title={t.info}>
        {org.pendingNameAt && (
          <div className="mb-4">
            <Alert tone="info">{fill(t.namePending, { vi: org.pendingNameVi ?? "—", en: org.pendingNameEn ?? "—" })}</Alert>
          </div>
        )}
        <OrgProfileForm dict={dict} needsApproval={nameNeedsApproval(org.verifyStatus)} values={{ nameKo: org.nameKo, nameVi: (org.pendingNameAt ? org.pendingNameVi : org.nameVi) ?? "", nameEn: (org.pendingNameAt ? org.pendingNameEn : org.nameEn) ?? "", region: org.region, website: org.website ?? "", description: org.description ?? "", descLang: org.descLang ?? lang }} />
      </FormSection>
    </div>
  );
}
