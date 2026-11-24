import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Минимальный образ для Docker: .next/standalone + server.js
  output: "standalone",
  // Значок dev-режима не перекрывает нижнюю навигацию
  devIndicators: { position: "top-right" },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // Внимание: это правило делает и *.module.css глобальным CSS (импорт классов — undefined).
    // CSS-модули не используем: стили компонентов — Tailwind или классы в globals.css.
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
