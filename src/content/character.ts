// Образ персонажа (макет «15.3 · Создание персонажа»): цвет кожи, волосы, толстовка.
// В профиле хранится id варианта (Profile.baseLook), цвет берётся отсюда — палитру можно менять без миграции.
import { z } from "zod";

export type LookOption = { id: string; color: string; label: string };

export const lookOptions = {
  skin: [
    { id: "light", color: "#f7d7bd", label: "Светлая кожа" },
    { id: "beige", color: "#f1c8a5", label: "Бежевая кожа" },
    { id: "tan", color: "#c68b5b", label: "Смуглая кожа" },
    { id: "dark", color: "#8a5a3b", label: "Тёмная кожа" },
  ],
  hair: [
    { id: "brown", color: "#2b2118", label: "Тёмно-каштановые волосы" },
    { id: "black", color: "#1b1b1b", label: "Чёрные волосы" },
    { id: "red", color: "#b5651d", label: "Рыжие волосы" },
    { id: "blond", color: "#e6c47a", label: "Светлые волосы" },
  ],
  top: [
    { id: "gray", color: "#8d8d95", label: "Серая толстовка" },
    { id: "red", color: "#e9110b", label: "Красная толстовка" },
    { id: "violet", color: "#522c80", label: "Фиолетовая толстовка" },
    { id: "blue", color: "#3b82f6", label: "Синяя толстовка" },
  ],
} satisfies Record<string, LookOption[]>;

export type LookPart = keyof typeof lookOptions;
export const lookParts: { part: LookPart; title: string }[] = [
  { part: "skin", title: "Цвет кожи" },
  { part: "hair", title: "Волосы" },
  { part: "top", title: "Толстовка" },
];

const ids = (part: LookPart) => lookOptions[part].map((o) => o.id) as [string, ...string[]];

/** Образ, как его присылает клиент и хранит профиль. */
export const lookSchema = z
  .object({ skin: z.enum(ids("skin")), hair: z.enum(ids("hair")), top: z.enum(ids("top")) })
  .strict();
export type Look = z.infer<typeof lookSchema>;

export const defaultLook: Look = { skin: "beige", hair: "brown", top: "gray" };

/** Образ из БД (Json) → проверенный; мусор или пусто → null. */
export function parseLook(value: unknown): Look | null {
  const parsed = lookSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Цвета образа для рисунка. */
export function lookColors(look: Look) {
  const color = (part: LookPart) => lookOptions[part].find((o) => o.id === look[part])!.color;
  return { skin: color("skin"), hair: color("hair"), top: color("top") };
}
