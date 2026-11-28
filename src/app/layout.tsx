import type { Metadata, Viewport } from "next";
// Шрифт раздаётся с нашего сервера (пакет @fontsource), без Google Fonts и CDN.
import "@fontsource-variable/inter";
import "./globals.css";
import { DeviceFrame } from "@/components/device-frame";
import { LOGO_PATH } from "@/lib/brand-icon";

export const metadata: Metadata = {
  title: "Рубликс",
  description: "Учебный биржевой симулятор для подростков",
  applicationName: "Рубликс",
  appleWebApp: { title: "Рубликс" },
  // Временный логотип — один файл public/brand/logo.svg (PNG для iPhone и манифеста строятся из него)
  icons: { icon: [{ url: LOGO_PATH, type: "image/svg+xml" }], apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f7f7f5",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru" className="h-full antialiased">
      <body className="min-h-app">
        {/* На компьютере — рамка телефона (макет «19»), на телефоне — без изменений */}
        <DeviceFrame>{children}</DeviceFrame>
      </body>
    </html>
  );
}
