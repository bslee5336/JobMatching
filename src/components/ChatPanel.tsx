"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { rateConversation } from "@/app/actions/chatReview";
import { Alert } from "./form";
import { Icon, btn } from "./ui";

export type ChatLine = { role: "user" | "assistant"; text: string };

type Event = { t: "conv"; id: string } | { t: "text"; d: string } | { t: "tool"; name: string } | { t: "escalated" } | { t: "done" } | { t: "error"; code: string };

/** 링크만 클릭 가능하게 (마크다운 렌더링 없음 — 모델에게 일반 텍스트로 쓰도록 지시) */
function linkify(text: string): ReactNode[] {
  return text.split(/(https?:\/\/[^\s)]+)/g).map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a key={i} href={part} className="break-all text-brand-700 underline" target="_blank" rel="noreferrer">
        {part}
      </a>
    ) : (
      part
    ),
  );
}

export function ChatPanel({
  lang,
  dict,
  initial,
  conversationId,
  basePath = "/chat",
  suggestions,
  initialRating = null,
}: {
  lang: Locale;
  dict: Dictionary;
  initial: ChatLine[];
  conversationId: string | null;
  /** 대화 주소 (언어 제외), 예: "/chat", "/org/assistant" */
  basePath?: string;
  suggestions?: string[];
  /** 이 대화에 남긴 평가 (1 / -1) */
  initialRating?: number | null;
}) {
  const t = dict.chat;
  const chips = suggestions ?? t.suggestions;
  const [lines, setLines] = useState<ChatLine[]>(initial);
  const [convId, setConvId] = useState(conversationId);
  const [busy, setBusy] = useState(false);
  const [tool, setTool] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [input, setInput] = useState("");
  const [rating, setRating] = useState<number | null>(initialRating);
  const rate = async (r: 1 | -1) => {
    if (!convId) return;
    setRating(r);
    const res = await rateConversation(convId, r);
    if (!res.ok) setRating(null);
  };
  const endRef = useRef<HTMLDivElement>(null);
  const scroll = () => requestAnimationFrame(() => endRef.current?.scrollIntoView({ block: "end" }));

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setNotice(null);
    setInput("");
    setLines((l) => [...l, { role: "user", text: message }, { role: "assistant", text: "" }]);
    scroll();
    const appendText = (d: string) =>
      setLines((l) => {
        const copy = [...l];
        copy[copy.length - 1] = { role: "assistant", text: copy[copy.length - 1].text + d };
        return copy;
      });
    const rollback = () => setLines((l) => l.slice(0, -2));
    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message, conversationId: convId, lang }) });
      if (!res.ok || !res.body) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        rollback();
        setNotice({ tone: "error", text: err.error === "consent" ? t.needConsent : err.error === "unavailable" ? t.unavailable : err.error === "planRequired" ? t.planRequired : t.error });
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (!line.trim()) continue;
          const e = JSON.parse(line) as Event;
          if (e.t === "conv") {
            setConvId(e.id);
            history.replaceState(null, "", `/${lang}${basePath}?c=${e.id}`);
          } else if (e.t === "text") {
            setTool(null);
            appendText(e.d);
            scroll();
          } else if (e.t === "tool") {
            setTool(e.name);
            appendText("\n\n");
          } else if (e.t === "escalated") setNotice({ tone: "info", text: t.escalated });
          else if (e.t === "error") {
            rollback();
            setNotice({ tone: "error", text: e.code === "refused" ? t.refused : t.error });
          }
        }
      }
    } catch {
      rollback();
      setNotice({ tone: "error", text: t.error });
    } finally {
      setBusy(false);
      setTool(null);
    }
  }

  const onSubmit = (ev: FormEvent) => {
    ev.preventDefault();
    void send(input);
  };

  return (
    <div className="flex min-h-[60vh] flex-col rounded-2xl border bg-white shadow-card">
      <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6" aria-live="polite">
        {lines.length === 0 && (
          <div className="py-10 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-violet-50 text-violet-600">
              <Icon name="chat" className="size-6" />
            </span>
            <p className="mt-3 font-semibold">{t.empty}</p>
            <div className="mx-auto mt-5 flex max-w-xl flex-col gap-2">
              {chips.map((s) => (
                <button key={s} onClick={() => void send(s)} className="rounded-xl border px-4 py-2.5 text-left text-sm text-slate-700 hover:border-brand-300 hover:bg-brand-50">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {lines.map((l, i) => (
          <div key={i} className={`flex ${l.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${l.role === "user" ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-800"}`}>
              {l.role === "assistant" && !l.text && busy && i === lines.length - 1 ? (
                <span className="inline-flex items-center gap-2 text-slate-500">
                  <Icon name="clock" className="size-4 animate-pulse" />
                  {tool ? fill(t.toolRunning, { tool: t.tools[tool as keyof typeof t.tools] ?? tool }) : t.thinking}
                </span>
              ) : (
                linkify(l.text.trim())
              )}
            </div>
          </div>
        ))}
        {busy && tool && lines[lines.length - 1]?.text && (
          <p className="text-xs text-slate-500">{fill(t.toolRunning, { tool: t.tools[tool as keyof typeof t.tools] ?? tool })}</p>
        )}
        <div ref={endRef} />
      </div>
      <div className="space-y-2 border-t p-3 sm:p-4">
        {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
        <form onSubmit={onSubmit} className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={2000}
            placeholder={t.placeholder}
            aria-label={t.placeholder}
            className="h-11 min-w-0 flex-1 rounded-xl border px-3.5 text-sm focus:border-brand-500 focus:ring-4 focus:ring-brand-100 focus:outline-none"
          />
          <button disabled={busy || !input.trim()} className={`${btn.base} ${btn.primary} h-11 px-4`} aria-label={t.send}>
            <Icon name="send" className="size-4" />
            <span className="max-sm:hidden">{t.send}</span>
          </button>
        </form>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] leading-relaxed text-slate-400">
            {t.disclaimer} {t.retention}
          </p>
          {convId && !busy && lines.some((l) => l.role === "assistant" && l.text) && (
            <div className="flex items-center gap-1 text-xs text-slate-500" role="group" aria-label={t.rateLabel}>
              <span>{rating ? t.rateThanks : t.rateLabel}</span>
              {([1, -1] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => rate(r)}
                  aria-pressed={rating === r}
                  aria-label={r === 1 ? t.rateUp : t.rateDown}
                  className={`rounded-lg px-1.5 py-0.5 text-base transition-colors ${rating === r ? "bg-brand-50 ring-1 ring-brand-300" : "opacity-60 hover:bg-slate-100 hover:opacity-100"}`}
                >
                  {r === 1 ? "👍" : "👎"}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
