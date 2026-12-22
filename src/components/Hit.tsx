"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** 화면을 열 때 조회 수를 하나 더한다. 쿠키를 쓰지 않고, 추적 거부(DNT)를 켠 브라우저는 세지 않는다 */
export function Hit() {
  const pathname = usePathname();
  useEffect(() => {
    if (navigator.doNotTrack === "1") return;
    let first = false;
    try {
      first = !sessionStorage.getItem("kb_seen");
      sessionStorage.setItem("kb_seen", "1");
    } catch {
      /* 저장소를 막은 브라우저는 조회 수만 센다 */
    }
    const u = first ? (new URLSearchParams(window.location.search).get("utm_source") ?? "") : "";
    fetch("/api/hit", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ p: pathname, first, u, r: first ? document.referrer : "" }) }).catch(() => undefined);
  }, [pathname]);
  return null;
}
