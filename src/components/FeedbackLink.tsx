"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** 보던 화면을 함께 넘긴다 (주소의 ? 뒤는 넣지 않는다) */
export function FeedbackLink({ lang, label }: { lang: string; label: string }) {
  const path = usePathname();
  return (
    <Link href={path.endsWith("/feedback") ? path : `/${lang}/feedback?from=${encodeURIComponent(path)}`} className="font-medium text-brand-700 hover:underline">
      {label}
    </Link>
  );
}
