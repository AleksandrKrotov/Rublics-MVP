import { randomInt } from "node:crypto";
import { profile } from "@/config/economy";

/**
 * Случайный 8-значный publicId. Не автоинкремент: нельзя перебрать профили
 * и узнать число пользователей. Уникальность гарантирует @unique в БД —
 * при коллизии вызывающий код повторяет попытку.
 */
export function generatePublicId(): number {
  const [min, max] = profile.publicIdRange;
  return randomInt(min, max + 1);
}

/** Временный ник до выбора своего: «Игрок_NNNN» (последние 4 цифры publicId). */
export function tempNickname(publicId: number): string {
  return `${profile.nickname.tempPrefix}${String(publicId).slice(-4)}`;
}
