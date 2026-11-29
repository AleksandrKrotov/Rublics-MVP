// Персонаж, правила ника, «раз в 30 дней», сроки удаления аккаунта — чистые функции.
import { describe, expect, it } from "vitest";
import { profile } from "@/config/economy";
import { defaultLook, lookColors, lookSchema, parseLook } from "@/content/character";
import { deletionCutoff, deletionDueAt } from "@/lib/account/deletion-rules";
import {
  canChangeNickname,
  checkChosenNickname,
  formatDayMonth,
  nicknameChangeAvailableAt,
  nicknameKey,
} from "@/lib/nickname/rules";

const DAY = 24 * 60 * 60 * 1000;
const ok = (n: string) => checkChosenNickname(n).ok;

describe("образ персонажа", () => {
  it("принимает только варианты из палитры", () => {
    expect(lookSchema.safeParse(defaultLook).success).toBe(true);
    expect(lookSchema.safeParse({ ...defaultLook, skin: "#ff0000" }).success).toBe(false);
    expect(lookSchema.safeParse({ ...defaultLook, hat: "red" }).success).toBe(false);
    expect(lookSchema.safeParse({ skin: "beige" }).success).toBe(false);
  });
  it("мусор из БД → null, цвета берутся из палитры", () => {
    expect(parseLook(null)).toBeNull();
    expect(parseLook({ skin: 1 })).toBeNull();
    expect(lookColors(defaultLook).skin).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("правила ника", () => {
  it(`${profile.nickname.minLength}–${profile.nickname.maxLength} символов, буквы, цифры и «_»`, () => {
    expect(ok("Тихий_Лис")).toBe(true);
    expect(ok("Bull_77")).toBe(true);
    expect(ok("ab")).toBe(false);
    expect(ok("a".repeat(profile.nickname.maxLength + 1))).toBe(false);
    expect(ok("a".repeat(profile.nickname.maxLength))).toBe(true);
    expect(ok("Тихий Лис")).toBe(false);
    expect(ok("bull-trader")).toBe(false);
    expect(ok("лис!")).toBe(false);
  });
  it("нельзя выдавать себя за временный ник", () => {
    expect(ok(`${profile.nickname.tempPrefix}1234`)).toBe(false);
    expect(ok(`${profile.nickname.tempPrefix.toLowerCase()}abc`)).toBe(false);
  });
  it("уникальность без учёта регистра: один ключ", () => {
    expect(nicknameKey("Тихий_Лис")).toBe(nicknameKey("тихий_ЛИС"));
    expect(nicknameKey("Bull")).toBe(nicknameKey("bULL"));
  });
});

describe("смена ника раз в N дней", () => {
  const changedAt = new Date("2026-11-21T12:00:00Z");
  const days = profile.nickname.changeCooldownDays;

  it("временный ник меняется сразу", () => {
    expect(nicknameChangeAvailableAt({ nicknameStatus: "TEMP", nicknameChangedAt: null })).toBeNull();
    expect(canChangeNickname({ nicknameStatus: "TEMP", nicknameChangedAt: changedAt }, changedAt)).toBe(true);
  });
  it(`выбранный — через ${days} дней после смены`, () => {
    const p = { nicknameStatus: "APPROVED", nicknameChangedAt: changedAt };
    const at = nicknameChangeAvailableAt(p)!;
    expect(at.getTime() - changedAt.getTime()).toBe(days * DAY);
    expect(canChangeNickname(p, new Date(at.getTime() - 1))).toBe(false);
    expect(canChangeNickname(p, at)).toBe(true);
    expect(formatDayMonth(at)).toBe("21 декабря");
  });
});

describe("удаление аккаунта", () => {
  const requested = new Date("2026-11-28T10:00:00Z");
  it(`удаляется через ${profile.accountDeletionGraceDays} дней`, () => {
    expect(deletionDueAt(requested).getTime() - requested.getTime()).toBe(profile.accountDeletionGraceDays * DAY);
    expect(formatDayMonth(deletionDueAt(requested))).toBe("28 декабря");
  });
  it("порог: запросы старше срока — к удалению", () => {
    const now = deletionDueAt(requested);
    expect(deletionCutoff(now).getTime()).toBe(requested.getTime());
    expect(deletionCutoff(new Date(now.getTime() - 1)) < requested).toBe(true);
  });
});
