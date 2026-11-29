// Правила выбора ника — чистые функции (сервер, клиент, тесты). Числа — profile.nickname в economy.ts.
import { profile } from "@/config/economy";
import { checkNickname, type NicknameCheck } from "@/lib/nickname/validate";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Ключ уникальности: без учёта регистра. */
export const nicknameKey = (nickname: string) => nickname.trim().toLowerCase();

/** Проверка ника, который игрок выбирает сам: формат + нельзя выдавать себя за временный «Игрок_NNNN». */
export function checkChosenNickname(raw: string): NicknameCheck {
  const check = checkNickname(raw);
  if (!check.ok) return check;
  if (nicknameKey(check.nickname).startsWith(profile.nickname.tempPrefix.toLowerCase())) {
    return { ok: false, reason: "CHARS", message: `Ник не может начинаться с «${profile.nickname.tempPrefix}».` };
  }
  return check;
}

/**
 * Когда можно сменить ник: временный — сразу (null), выбранный — через changeCooldownDays после прошлой смены.
 */
export function nicknameChangeAvailableAt(p: { nicknameStatus: string; nicknameChangedAt: Date | null }): Date | null {
  if (p.nicknameStatus === "TEMP" || !p.nicknameChangedAt) return null;
  return new Date(p.nicknameChangedAt.getTime() + profile.nickname.changeCooldownDays * DAY_MS);
}

export function canChangeNickname(p: { nicknameStatus: string; nicknameChangedAt: Date | null }, now = new Date()) {
  const at = nicknameChangeAvailableAt(p);
  return !at || at <= now;
}

/** «21 декабря» по Москве. */
export const formatDayMonth = (d: Date) =>
  d.toLocaleDateString("ru-RU", { day: "numeric", month: "long", timeZone: "Europe/Moscow" });

export const TAKEN_MESSAGE = "Этот ник уже занят. Выбери другой.";
