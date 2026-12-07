// Образ персонажа (макет «15.3 · Создание персонажа»). Набор параметров — как у SVG-персонажа moti4k
// (кожа, лицо, причёска, верх, низ, обувь, аксессуар), цвета — палитра макетов design/.
// В профиле хранится id варианта (Profile.baseLook), цвет берётся отсюда — палитру можно менять без миграции.
// Поля skin / hair / top — прежние (цвет кожи, цвет волос, цвет верха): старые образы читаются как есть,
// новые поля без значения получают вариант, ближайший к прежнему рисунку (миграция 20261207000000_character_avatar).
import { z } from "zod";

export type LookOption = { id: string; color: string; label: string };

export const lookOptions = {
  skin: [
    { id: "light", color: "#f7d7bd", label: "Светлая кожа" },
    { id: "beige", color: "#f1c8a5", label: "Бежевая кожа" },
    { id: "tan", color: "#c68b5b", label: "Смуглая кожа" },
    { id: "dark", color: "#8a5a3b", label: "Тёмная кожа" },
  ],
  face: [
    { id: "oval", color: "#f1c8a5", label: "Овальное лицо" },
    { id: "long", color: "#f1c8a5", label: "Вытянутое лицо" },
    { id: "round", color: "#f1c8a5", label: "Круглое лицо" },
    { id: "sharp", color: "#f1c8a5", label: "Острый подбородок" },
    { id: "soft", color: "#f1c8a5", label: "Мягкий подбородок" },
  ],
  hairStyle: [
    { id: "short", color: "#2b2118", label: "Короткая стрижка" },
    { id: "neat", color: "#2b2118", label: "Аккуратная стрижка" },
    { id: "bob", color: "#2b2118", label: "Каре" },
    { id: "long", color: "#2b2118", label: "Длинные волосы" },
    { id: "tail", color: "#2b2118", label: "Хвостик" },
    { id: "curly", color: "#2b2118", label: "Кудри" },
  ],
  hair: [
    { id: "brown", color: "#2b2118", label: "Тёмно-каштановые волосы" },
    { id: "black", color: "#1b1b1b", label: "Чёрные волосы" },
    { id: "red", color: "#b5651d", label: "Рыжие волосы" },
    { id: "blond", color: "#e6c47a", label: "Светлые волосы" },
  ],
  topStyle: [
    { id: "hoodie", color: "#8d8d95", label: "Худи" },
    { id: "sweatshirt", color: "#8d8d95", label: "Свитшот" },
    { id: "shirt", color: "#8d8d95", label: "Рубашка" },
    { id: "jacket", color: "#8d8d95", label: "Куртка с футболкой" },
  ],
  top: [
    { id: "gray", color: "#8d8d95", label: "Серая толстовка" },
    { id: "red", color: "#e9110b", label: "Красная толстовка" },
    { id: "violet", color: "#522c80", label: "Фиолетовая толстовка" },
    { id: "blue", color: "#3b82f6", label: "Синяя толстовка" },
  ],
  bottom: [
    { id: "jeans", color: "#2f3d5c", label: "Тёмные джинсы" },
    { id: "trousers", color: "#3d3d3d", label: "Чёрные брюки" },
    { id: "shorts", color: "#757575", label: "Серые шорты" },
    { id: "skirt", color: "#522c80", label: "Фиолетовая юбка" },
  ],
  shoes: [
    { id: "white", color: "#ffffff", label: "Белые кеды" },
    { id: "black", color: "#3d3d3d", label: "Чёрные кеды" },
    { id: "brown", color: "#8a5a3b", label: "Коричневые ботинки" },
  ],
  accessory: [
    { id: "none", color: "#ececE8", label: "Без аксессуара" },
    { id: "watch", color: "#757575", label: "Часы" },
    { id: "glasses", color: "#3d3d3d", label: "Очки" },
  ],
} satisfies Record<string, LookOption[]>;

export type LookPart = keyof typeof lookOptions;

/** Группы в редакторе. «swatch» — кружок цвета, «chip» — подпись. */
export const lookParts: { part: LookPart; title: string; kind: "swatch" | "chip" }[] = [
  { part: "skin", title: "Цвет кожи", kind: "swatch" },
  { part: "face", title: "Лицо", kind: "chip" },
  { part: "hairStyle", title: "Причёска", kind: "chip" },
  { part: "hair", title: "Волосы", kind: "swatch" },
  { part: "topStyle", title: "Верх", kind: "chip" },
  { part: "top", title: "Цвет верха", kind: "swatch" },
  { part: "bottom", title: "Низ", kind: "chip" },
  { part: "shoes", title: "Обувь", kind: "chip" },
  { part: "accessory", title: "Аксессуар", kind: "chip" },
];

const ids = (part: LookPart) => lookOptions[part].map((o) => o.id) as [string, ...string[]];

/**
 * Новые поля образа по умолчанию — как выглядел прежний персонаж: короткая стрижка, худи,
 * тёмные джинсы и белые кеды (стартовые вещи гардероба), без аксессуара.
 */
export const lookFieldDefaults = {
  face: "oval",
  hairStyle: "short",
  topStyle: "hoodie",
  bottom: "jeans",
  shoes: "white",
  accessory: "none",
} as const;

/** Образ, как его присылает клиент и хранит профиль. */
export const lookSchema = z
  .object({
    skin: z.enum(ids("skin")),
    hair: z.enum(ids("hair")),
    top: z.enum(ids("top")),
    face: z.enum(ids("face")).default(lookFieldDefaults.face),
    hairStyle: z.enum(ids("hairStyle")).default(lookFieldDefaults.hairStyle),
    topStyle: z.enum(ids("topStyle")).default(lookFieldDefaults.topStyle),
    bottom: z.enum(ids("bottom")).default(lookFieldDefaults.bottom),
    shoes: z.enum(ids("shoes")).default(lookFieldDefaults.shoes),
    accessory: z.enum(ids("accessory")).default(lookFieldDefaults.accessory),
  })
  .strict();
export type Look = z.infer<typeof lookSchema>;

export const defaultLook: Look = { skin: "beige", hair: "brown", top: "gray", ...lookFieldDefaults };

/** Образ из БД (Json) → проверенный; мусор или пусто → null. Старый образ {skin, hair, top} дополняется. */
export function parseLook(value: unknown): Look | null {
  const parsed = lookSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function lookOption(part: LookPart, id: string): LookOption {
  return lookOptions[part].find((o) => o.id === id) ?? lookOptions[part][0];
}

/** Цвета образа для рисунка. */
export function lookColors(look: Look) {
  return { skin: lookOption("skin", look.skin).color, hair: lookOption("hair", look.hair).color, top: lookOption("top", look.top).color };
}

/** Название верха из образа: «Худи серое», «Рубашка синяя» — для стартовой вещи гардероба. */
const TOP_COLOR_WORD: Record<string, [string, string, string]> = {
  gray: ["серое", "серая", "серый"],
  red: ["красное", "красная", "красный"],
  violet: ["фиолетовое", "фиолетовая", "фиолетовый"],
  blue: ["синее", "синяя", "синий"],
};
export function baseTopName(look: Pick<Look, "top" | "topStyle">) {
  const [neuter, fem, masc] = TOP_COLOR_WORD[look.top] ?? ["", "", ""];
  switch (look.topStyle) {
    case "sweatshirt":
      return `Свитшот ${masc}`.trim();
    case "shirt":
      return `Рубашка ${fem}`.trim();
    case "jacket":
      return `Куртка ${fem}`.trim();
    default:
      return `Худи ${neuter}`.trim();
  }
}
