import type { ReactNode } from "react";

export type Tone = "slate" | "brand" | "amber" | "emerald" | "red" | "violet";

const tones: Record<Tone, string> = {
  slate: "bg-slate-100 text-slate-700",
  brand: "bg-brand-50 text-brand-800",
  amber: "bg-amber-100 text-amber-900",
  emerald: "bg-emerald-100 text-emerald-800",
  red: "bg-red-100 text-red-800",
  violet: "bg-violet-100 text-violet-800",
};

export function Pill({ tone = "slate", children, className = "" }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${tones[tone]} ${className}`}>{children}</span>;
}

export function statusTone(status: string): Tone {
  if (["COMPLETED", "ACCEPTED", "OPEN", "ELIGIBLE", "CONTRACTED"].includes(status)) return "emerald";
  if (["REJECTED", "WITHDRAWN", "VISA_DENIED", "DECLINED", "CANCELLED", "INELIGIBLE", "CLOSED", "REMOVED", "SUSPENDED", "DISMISSED"].includes(status)) return status === "CLOSED" ? "slate" : "red";
  if (["OFFERED", "VISA_PROCESSING", "IN_PROGRESS"].includes(status)) return "violet";
  if (["NEEDS_ACTION", "DRAFT", "REVIEW", "PENDING"].includes(status)) return "amber";
  return "brand";
}
