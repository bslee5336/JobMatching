import { Icon } from "./ui";

/** 기관 로고. 없으면 기관 아이콘 */
export function OrgLogo({ org, size = "size-14" }: { org: { id: string; logoFile: string | null; nameKo: string }; size?: string }) {
  return (
    <span className={`grid ${size} shrink-0 place-items-center overflow-hidden rounded-xl border bg-white text-slate-500`}>
      {org.logoFile ? (
        // eslint-disable-next-line @next/next/no-img-element -- 업로드한 작은 로고를 그대로 보여 준다
        <img src={`/api/orgs/${org.id}/logo?v=${org.logoFile.slice(-20, -4)}`} alt="" className="size-full object-contain p-1" />
      ) : (
        <Icon name="building" />
      )}
    </span>
  );
}
