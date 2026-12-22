"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * 헤더의 펼침 메뉴. JS 없이도 열리고(details), JS가 있으면 항목을 누르거나 바깥을 누르거나 Esc를 누를 때 닫힌다.
 * 헤더는 화면을 옮겨도 그대로 남아 있어서 직접 닫아야 한다.
 */
export function NavMenu({ label, trigger, className = "", panelClassName = "", children }: { label: string; trigger: ReactNode; className?: string; panelClassName?: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = () => ref.current?.removeAttribute("open");
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !ref.current?.open) return;
      close();
      ref.current.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  return (
    <details ref={ref} className={className}>
      <summary aria-label={label} className="flex cursor-pointer list-none items-center rounded-xl [&::-webkit-details-marker]:hidden">
        {trigger}
      </summary>
      <div
        className={panelClassName}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) ref.current?.removeAttribute("open");
        }}
      >
        {children}
      </div>
    </details>
  );
}
