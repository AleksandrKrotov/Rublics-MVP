import { describe, expect, it } from "vitest";
import { profile } from "@/config/economy";
import { generateNickname } from "@/lib/nickname/generate";
import { checkNickname } from "@/lib/nickname/validate";

const reason = (n: string) => {
  const r = checkNickname(n);
  return r.ok ? "OK" : r.reason;
};

describe("фильтр ников: правила", () => {
  it("нормальные ники проходят", () => {
    for (const n of ["Тихий_Бык", "Bull_Trader", "Comet_77", "Диван_2010", "Ёжик_42", "abc"]) {
      expect(reason(n), n).toBe("OK");
    }
  });

  it("длина 3–16", () => {
    expect(reason("ab")).toBe("LENGTH");
    expect(reason("a".repeat(17))).toBe("LENGTH");
    expect(reason("a".repeat(16))).toBe("OK");
  });

  it("только буквы, цифры и «_»", () => {
    expect(reason("Тихий Бык")).toBe("CHARS");
    expect(reason("bull-trader")).toBe("CHARS");
    expect(reason("bull.ru")).toBe("CHARS");
  });

  it("нужна хотя бы одна буква", () => {
    expect(reason("___")).toBe("NO_LETTERS");
    expect(reason("123456")).toBe("NO_LETTERS");
  });

  it("пробелы по краям обрезаются", () => {
    const r = checkNickname("  Тихий_Бык  ");
    expect(r.ok && r.nickname).toBe("Тихий_Бык");
  });
});

describe("фильтр ников: запрещённое", () => {
  it("телефон", () => {
    expect(reason("a89161234567")).toBe("PHONE");
    expect(reason("Бык_9161234")).toBe("PHONE");
  });

  it("ссылки и контакты", () => {
    expect(reason("vk_com_ivan")).toBe("LINK");
    expect(reason("www_site")).toBe("LINK");
    expect(reason("t_me_bull")).toBe("LINK");
  });

  it("бренды и банки — подстрокой", () => {
    expect(reason("Сбер_Фан")).toBe("BRAND");
    expect(reason("SBER_fan")).toBe("BRAND");
    expect(reason("суперсбер")).toBe("BRAND");
  });

  it("обходы: цифры вместо букв и латиница вместо кириллицы", () => {
    expect(reason("s6er")).toBe("BRAND"); // 6 → b
    expect(reason("Cбер_фан")).toBe("MIXED_SCRIPTS"); // латинская C в кириллице
    expect(reason("СБЕР")).toBe("BRAND");
    expect(reason("Яndex")).toBe("MIXED_SCRIPTS");
  });

  it("имена и фамилии — целым словом, а не подстрокой", () => {
    expect(reason("Саша_2010")).toBe("NAME");
    expect(reason("Ivan_Pro")).toBe("NAME");
    expect(reason("Иванов")).toBe("NAME");
    expect(reason("Диван")).toBe("OK"); // «иван» внутри слова — не имя
  });

  it("мат (по словарю-заглушке)", () => {
    expect(reason("плохоеслово1")).toBe("PROFANITY");
    expect(reason("я_ПЛОХОЕСЛОВО")).toBe("PROFANITY");
  });
});

describe("генератор ников", () => {
  it("Прилагательное_Существительное, в пределах длины, проходит фильтр", () => {
    let seed = 1;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 500; i++) {
      const n = generateNickname(random);
      expect(n).toMatch(/^[А-ЯЁ][а-яё]+_[А-ЯЁ][а-яё]+$/);
      expect(n.length).toBeLessThanOrEqual(profile.nickname.maxLength);
      expect(checkNickname(n).ok, n).toBe(true);
    }
  });
});
