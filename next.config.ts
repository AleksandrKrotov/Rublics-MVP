import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Минимальный образ для Docker: .next/standalone + server.js
  output: "standalone",
  // Значок dev-режима не перекрывает нижнюю навигацию
  devIndicators: { position: "top-right" },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
