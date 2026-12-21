"use client";

import { useEffect } from "react";

/** 서비스 워커 등록 (홈 화면 설치·오프라인 안내·푸시) */
export function ServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator && location.protocol === "https:") {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
  }, []);
  return null;
}
