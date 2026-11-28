import type { MetadataRoute } from "next";
import { LOGO_PATH } from "@/lib/brand-icon";

// «Добавить на экран «Домой»»: название и иконки (из public/brand/logo.svg)
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Рубликс",
    short_name: "Рубликс",
    description: "Учебный биржевой симулятор для подростков",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f7f5",
    theme_color: "#f7f7f5",
    icons: [
      { src: LOGO_PATH, sizes: "any", type: "image/svg+xml" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
