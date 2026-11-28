import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

/** Единственный исходник логотипа: заменить логотип — заменить этот файл. */
export const LOGO_PATH = "/brand/logo.svg";

/**
 * PNG-иконка из logo.svg (apple-touch-icon и иконки манифеста — им нужен PNG).
 * Фон белый: iOS заливает прозрачные углы чёрным.
 */
export async function brandIconPng(size: number) {
  const svg = await readFile(join(process.cwd(), "public", LOGO_PATH));
  const src = `data:image/svg+xml;base64,${svg.toString("base64")}`;
  const inner = Math.round(size * 0.84);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#ffffff" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse рисует только <img> */}
        <img src={src} width={inner} height={inner} alt="" />
      </div>
    ),
    { width: size, height: size },
  );
}
