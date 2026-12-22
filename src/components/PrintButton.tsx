"use client";

import { btn } from "./ui";

export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={`${btn.base} ${btn.primary} ${btn.md}`}>
      {label}
    </button>
  );
}
