import type { Metadata, Viewport } from "next";
// Шрифт раздаётся с нашего сервера (пакет @fontsource), без Google Fonts и CDN.
import "@fontsource-variable/golos-text";
import "./globals.css";

export const metadata: Metadata = {
  title: "Рубликс",
  description: "Учебный биржевой симулятор для подростков",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru" className="h-full antialiased">
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
