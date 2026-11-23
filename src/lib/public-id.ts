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

/**
 * Подбор свободного publicId: генерируем, пока не найдём незанятый, не больше maxAttempts раз.
 * isTaken — проверка в БД (передаётся снаружи, чтобы логику можно было тестировать).
 */
export async function pickUniquePublicId(
  isTaken: (id: number) => Promise<boolean>,
  generate: () => number = generatePublicId,
  maxAttempts: number = profile.publicIdMaxAttempts,
): Promise<number> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const id = generate();
    if (!(await isTaken(id))) return id;
  }
  throw new Error("Не удалось подобрать свободный publicId");
}

/** Временный ник до выбора своего: «Игрок_NNNN» (последние 4 цифры publicId). */
export function tempNickname(publicId: number): string {
  return `${profile.nickname.tempPrefix}${String(publicId).slice(-4)}`;
}
