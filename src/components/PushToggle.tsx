"use client";

import { useEffect, useState } from "react";
import { deletePushSubscription, savePushSubscription } from "@/app/actions/push";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Icon, btn } from "./ui";

function keyBytes(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type State = "loading" | "unsupported" | "denied" | "off" | "on";

/** 이 기기에서 푸시 알림 켜기·끄기 (서비스 워커 + Web Push). iPhone은 홈 화면에 추가한 뒤에만 된다 */
export function PushToggle({ publicKey, dict }: { publicKey: string; dict: Dictionary }) {
  const t = dict.push;
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setState("unsupported");
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  async function toggle() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (state === "on" && existing) {
        await deletePushSubscription(existing.endpoint);
        await existing.unsubscribe();
        setState("off");
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setState(perm === "denied" ? "denied" : "off");
      const sub = existing ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
      const r = await savePushSubscription(JSON.parse(JSON.stringify(sub)), navigator.userAgent);
      setState(r.ok ? "on" : "off");
    } catch {
      setState("off");
    } finally {
      setBusy(false);
    }
  }

  const label = state === "on" ? t.on : state === "denied" ? t.denied : state === "unsupported" ? t.unsupported : t.off;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="flex items-center gap-2 text-slate-600">
        <Icon name="bell" className="size-4" />
        {state === "loading" ? "…" : label}
      </span>
      {(state === "on" || state === "off") && (
        <button onClick={toggle} disabled={busy} className={`${btn.base} ${btn.secondary} h-8 px-3 text-xs`}>
          {state === "on" ? t.turnOff : t.turnOn}
        </button>
      )}
    </div>
  );
}
