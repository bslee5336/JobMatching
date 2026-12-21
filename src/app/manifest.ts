import type { MetadataRoute } from "next";

// PWA: 홈 화면에 설치 (Android·iOS·데스크톱). 시작은 베트남어 — 언어 선택은 사이트 안에서
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "K-Bridge VN",
    short_name: "K-Bridge",
    description: "Kết nối việc làm & du học Việt Nam ↔ Hàn Quốc",
    start_url: "/vi/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#2546ea",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
