import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, Noto_Sans_KR } from "next/font/google";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import "../globals.css";
import { isLocale, locales } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { Header, HeaderShell } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Hit } from "@/components/Hit";
import { ServiceWorker } from "@/components/ServiceWorker";

export const viewport: Viewport = { themeColor: "#2546ea" };

const fontVn = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-vn",
  display: "swap",
});

// 한국어 글리프 (vi/en 페이지에서는 미리 불러오지 않음)
const fontKr = Noto_Sans_KR({
  weight: ["400", "500", "700", "800"],
  variable: "--font-kr",
  display: "swap",
  preload: false,
});

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const dict = await getDictionary(lang);
  return {
    title: `${dict.common.appName} — ${dict.common.tagline}`,
    description: dict.home.heroBody,
    appleWebApp: { capable: true, title: "K-Bridge", statusBarStyle: "default" },
    icons: { apple: "/icons/apple-touch-icon.png" },
  };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);

  return (
    <html lang={lang} className={`${fontVn.variable} ${fontKr.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <Suspense fallback={<HeaderShell lang={lang} />}>
          <Header lang={lang} dict={dict} />
        </Suspense>
        <main className="flex-1">{children}</main>
        <Footer lang={lang} dict={dict} />
        <ServiceWorker />
        <Suspense fallback={null}>
          <Hit />
        </Suspense>
      </body>
    </html>
  );
}
