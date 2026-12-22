import type { ReactNode, SVGProps } from "react";

// ───────── 스타일 프리셋 ─────────
export const btn = {
  base: "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60",
  primary: "bg-brand-600 text-white shadow-sm hover:bg-brand-700",
  secondary: "border bg-white text-slate-800 hover:bg-slate-50",
  ghost: "text-slate-700 hover:bg-slate-100",
  danger: "bg-red-600 text-white shadow-sm hover:bg-red-700",
  light: "bg-white text-brand-800 shadow-sm hover:bg-brand-50",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-6 text-base",
};

export const inputCls =
  "h-11 w-full rounded-xl border bg-white px-3.5 text-sm text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100";

export function Card({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`rounded-2xl border bg-white shadow-card ${className}`}>{children}</div>;
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap">
      <span className="relative grid size-8 place-items-center rounded-lg bg-gradient-to-br from-brand-600 to-brand-900 text-white shadow-sm">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round">
          <path d="M3 17c3-6 6-9 9-9s6 3 9 9" />
          <path d="M7 17v-3M12 17v-6M17 17v-3" />
        </svg>
        <span className="absolute -top-1 -right-1 size-2.5 rounded-full bg-gold-400 ring-2 ring-white" />
      </span>
      <span className={`text-[17px] font-bold tracking-tight ${light ? "text-white" : "text-slate-900"}`}>
        K-Bridge<span className="text-accent-500"> VN</span>
      </span>
    </span>
  );
}

// ───────── 아이콘 (stroke, 24px 그리드) ─────────
type IconName =
  | "briefcase"
  | "users"
  | "graduation"
  | "sparkles"
  | "shield"
  | "check"
  | "globe"
  | "arrow"
  | "user"
  | "building"
  | "plane"
  | "filter"
  | "clipboard"
  | "clock"
  | "x"
  | "logout"
  | "chat"
  | "thumbUp"
  | "thumbDown"
  | "refresh"
  | "send"
  | "bell"
  | "mail"
  | "handshake"
  | "translate"
  | "chart"
  | "inbox"
  | "calendar"
  | "heart"
  | "star";

const paths: Record<IconName, ReactNode> = {
  briefcase: (
    <>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" />
    </>
  ),
  graduation: (
    <>
      <path d="m12 4 10 5-10 5L2 9l10-5Z" />
      <path d="M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5M22 9v6" />
    </>
  ),
  sparkles: (
    <>
      <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3Z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3Z" />
      <path d="m8.5 12 2.5 2.5 4.5-5" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3Z" />
    </>
  ),
  arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  building: (
    <>
      <path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M2 21h20" />
      <path d="M8 7h4M8 11h4M8 15h4" />
    </>
  ),
  plane: <path d="M10.5 13.5 3 11l1.5-1.5 7.5 1L17 5.5a2 2 0 0 1 3 3L15 13.5l1 7.5L14.5 22.5 12 15l-3 3v2.5L7.5 22l-1-3.5L3 17.5 4.5 16H7l3.5-2.5Z" />,
  filter: <path d="M3 5h18l-7 8.5V19l-4 2v-7.5L3 5Z" />,
  clipboard: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  x: <path d="M6 6l12 12M18 6 6 18" />,
  logout: <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 8l-4 4 4 4M6 12h10" />,
  chat: <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 4v-4h0A1.5 1.5 0 0 1 4 14.5v-9ZM8 9h8M8 12h5" />,
  thumbUp: <path d="M7 11v9H4v-9h3Zm0 0 4-7a2 2 0 0 1 2.5 2.2L13 10h5.5a2 2 0 0 1 2 2.4l-1.3 6A2 2 0 0 1 17.2 20H7" />,
  thumbDown: <path d="M7 13V4H4v9h3Zm0 0 4 7a2 2 0 0 0 2.5-2.2L13 14h5.5a2 2 0 0 0 2-2.4l-1.3-6A2 2 0 0 0 17.2 4H7" />,
  refresh: <path d="M20 11a8 8 0 0 0-14.6-4.5M4 4v4h4m-4 5a8 8 0 0 0 14.6 4.5M20 20v-4h-4" />,
  send: <path d="M4 12 20 4l-6 16-3-7-7-1Z" />,
  bell: <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9ZM10 20a2.2 2.2 0 0 0 4 0" />,
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3.5 6.5 8.5 6.5 8.5-6.5" />
    </>
  ),
  handshake: <path d="m11 17 2 2a1.5 1.5 0 0 0 2-2l-1-1m-3 1-2.5-2.5M11 17l-3-3m6 2 1 1a1.5 1.5 0 0 0 2-2l-4.5-4.5L10 13a1.6 1.6 0 0 1-2.3-2.3L11.5 7l1.2-.6a3 3 0 0 1 2.6 0L17 7h4v8h-2.5M3 7h4l1-.5M3 7v8h2l3 3" />,
  translate: <path d="M4 5h9M8.5 3v2M6 5c.5 3 2.5 6 6 7.5M11 5c-.5 3-2.5 6-6.5 8M13 21l4-9 4 9M14.5 18h5" />,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />,
  inbox: <path d="M3 13h5l1.5 2.5h5L16 13h5M5.5 5h13L21 13v6H3v-6l2.5-8Z" />,
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  heart: <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z" />,
  star: <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z" />,
};

export function Icon({ name, className = "size-5", ...rest }: { name: IconName } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...rest}
    >
      {paths[name]}
    </svg>
  );
}

export type { IconName };
