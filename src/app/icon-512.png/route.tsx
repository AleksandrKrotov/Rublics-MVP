import { brandIconPng } from "@/lib/brand-icon";

// Иконка 512×512 для манифеста («Добавить на экран «Домой»»), строится из public/brand/logo.svg
export function GET() {
  return brandIconPng(512);
}
