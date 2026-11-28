import { brandIconPng } from "@/lib/brand-icon";

// apple-touch-icon 180×180 (iPhone, «На экран «Домой»»), строится из public/brand/logo.svg
export function GET() {
  return brandIconPng(180);
}
