import { profile } from "@/config/economy";
import {
  brands,
  firstNames,
  linkMarkers,
  profanity,
  surnames,
} from "@/content/nickname-filter/dictionaries";

export type NicknameRejectReason =
  | "LENGTH"
  | "CHARS"
  | "NO_LETTERS"
  | "MIXED_SCRIPTS"
  | "PHONE"
  | "LINK"
  | "NAME"
  | "BRAND"
  | "PROFANITY";

export type NicknameCheck =
  | { ok: true; nickname: string }
  | { ok: false; reason: NicknameRejectReason; message: string };

const { minLength, maxLength, pattern } = profile.nickname;

const MESSAGES: Record<NicknameRejectReason, string> = {
  LENGTH: `Ник должен быть от ${minLength} до ${maxLength} символов.`,
  CHARS: "Можно только буквы, цифры и «_».",
  NO_LETTERS: "В нике должна быть хотя бы одна буква.",
  MIXED_SCRIPTS: "Используй либо русские, либо латинские буквы — не вперемешку.",
  PHONE: "Похоже на номер телефона. Не пиши в нике личные данные.",
  LINK: "Ссылки и контакты в нике нельзя.",
  NAME: "Не используй в нике настоящие имена и фамилии — так безопаснее.",
  BRAND: "Названия брендов и банков в нике нельзя.",
  PROFANITY: "Такой ник не подойдёт. Попробуй другой.",
};

// Похожие латинские буквы → кириллица (обход фильтра «cбер» латиницей)
const LATIN_TO_CYR: Record<string, string> = {
  a: "а", b: "в", c: "с", e: "е", h: "н", k: "к", m: "м", o: "о", p: "р", t: "т", x: "х", y: "у",
};
// Цифры вместо букв
const DIGITS_TO_CYR: Record<string, string> = { "0": "о", "3": "з", "4": "ч", "6": "б", "8": "в" };
const DIGITS_TO_LAT: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "6": "b", "7": "t" };

const mapChars = (s: string, map: Record<string, string>) =>
  [...s].map((ch) => map[ch] ?? ch).join("");

function variants(lowerCompact: string): string[] {
  const cyr = mapChars(mapChars(lowerCompact, DIGITS_TO_CYR), LATIN_TO_CYR);
  const lat = mapChars(lowerCompact, DIGITS_TO_LAT);
  return [...new Set([lowerCompact, cyr, lat])];
}

const normalizeWord = (w: string) => w.toLowerCase().replace(/ё/g, "е");
const nameSet = new Set([...firstNames, ...surnames].map(normalizeWord));

/** Автофильтр ника. Чистая функция: одинаково работает на сервере и в тестах. */
export function checkNickname(raw: string): NicknameCheck {
  const nickname = raw.trim();
  const fail = (reason: NicknameRejectReason): NicknameCheck => ({
    ok: false,
    reason,
    message: MESSAGES[reason],
  });

  if (nickname.length < minLength || nickname.length > maxLength) return fail("LENGTH");
  if (!pattern.test(nickname)) return fail("CHARS");

  const hasCyr = /[А-Яа-яЁё]/.test(nickname);
  const hasLat = /[A-Za-z]/.test(nickname);
  if (!hasCyr && !hasLat) return fail("NO_LETTERS");
  if (hasCyr && hasLat) return fail("MIXED_SCRIPTS");

  const digits = nickname.replace(/\D/g, "");
  if (digits.length >= 7) return fail("PHONE");

  const lower = normalizeWord(nickname);
  const forms = variants(lower.replace(/_/g, ""));
  const containsAny = (list: string[]) =>
    list.some((w) => {
      const needle = normalizeWord(w);
      return needle.length > 0 && forms.some((f) => f.includes(needle));
    });

  if (containsAny(profanity)) return fail("PROFANITY");
  if (containsAny(linkMarkers)) return fail("LINK");
  if (containsAny(brands)) return fail("BRAND");

  const tokens = lower.split(/[_0-9]+/).filter(Boolean);
  const tokenForms = tokens.flatMap((t) => variants(t));
  if (tokenForms.some((t) => nameSet.has(t))) return fail("NAME");

  return { ok: true, nickname };
}
