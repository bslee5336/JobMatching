import type { ReactNode } from "react";
import { Icon, inputCls } from "./ui";

export const selectCls = `${inputCls} appearance-none pr-10`;
export const textareaCls = `${inputCls} h-auto min-h-28 py-3 leading-relaxed`;

export function Field({ label, hint, children, className = "" }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block space-y-1.5 text-sm ${className}`}>
      <span className="font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function FormSection({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="rounded-2xl border bg-white p-5 shadow-card sm:p-6">
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** 여러 개 선택하는 칩 형태 체크박스 */
export function ChipGroup({
  name,
  options,
  selected,
  label,
}: {
  name: string;
  options: { value: string; label: string }[];
  selected: readonly string[];
  label: string;
}) {
  return (
    <fieldset className="space-y-2 text-sm">
      <legend className="mb-1.5 font-medium text-slate-700">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className="cursor-pointer">
            <input type="checkbox" name={name} value={o.value} defaultChecked={selected.includes(o.value)} className="peer sr-only" />
            <span className="inline-flex items-center gap-1.5 rounded-full border bg-white px-3 py-1.5 text-slate-700 transition-colors peer-checked:border-brand-500 peer-checked:bg-brand-50 peer-checked:text-brand-800 peer-focus-visible:ring-4 peer-focus-visible:ring-brand-100 hover:bg-slate-50">
              {o.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Toggle({ name, label, defaultChecked }: { name: string; label: string; defaultChecked?: boolean }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 text-sm">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="size-4 rounded accent-brand-600" />
      <span className="font-medium text-slate-700">{label}</span>
    </label>
  );
}

export function Select({
  name,
  options,
  defaultValue,
  placeholder,
  required,
}: {
  name: string;
  options: { value: string; label: string }[];
  defaultValue?: string | null;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <span className="relative block">
      <select name={name} defaultValue={defaultValue ?? ""} required={required} className={selectCls}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <svg viewBox="0 0 24 24" aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-slate-500" fill="none" stroke="currentColor" strokeWidth={2}>
        <path d="m6 9 6 6 6-6" />
      </svg>
    </span>
  );
}

export function Alert({ tone, children }: { tone: "error" | "success" | "info"; children: ReactNode }) {
  const styles = {
    error: "border-red-100 bg-red-50 text-red-700",
    success: "border-emerald-100 bg-emerald-50 text-emerald-800",
    info: "border-amber-100 bg-amber-50 text-amber-900",
  }[tone];
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-sm ${styles}`}>
      <Icon name={tone === "error" ? "x" : tone === "success" ? "check" : "clock"} className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** 사전 객체 → 선택지 배열 */
export function optionsOf<T extends string>(codes: readonly T[], labels: Record<string, string>) {
  return codes.map((c) => ({ value: c, label: labels[c] ?? c }));
}
