import { brandIconPng } from "@/lib/brand-icon";

// Иконка 192×192 для манифеста («Добавить на экран «Домой»»), строится из public/brand/logo.svg
export function GET() {
  return brandIconPng(192);
}
