import { describe, expect, it, vi } from "vitest";
import { profile } from "@/config/economy";
import { generatePublicId, pickUniquePublicId, tempNickname } from "@/lib/public-id";

describe("publicId", () => {
  it("случайное 8-значное число в заданном диапазоне", () => {
    const [min, max] = profile.publicIdRange;
    const ids = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const id = generatePublicId();
      expect(Number.isInteger(id)).toBe(true);
      expect(id).toBeGreaterThanOrEqual(min);
      expect(id).toBeLessThanOrEqual(max);
      expect(String(id)).toHaveLength(8);
      ids.add(id);
    }
    // Не автоинкремент: 2000 подряд — почти все разные и не по порядку
    expect(ids.size).toBeGreaterThan(1990);
  });

  it("при коллизии пробует следующий", async () => {
    const generate = vi.fn().mockReturnValueOnce(11111111).mockReturnValueOnce(22222222).mockReturnValueOnce(33333333);
    const taken = new Set([11111111, 22222222]);
    const id = await pickUniquePublicId(async (x) => taken.has(x), generate, 10);
    expect(id).toBe(33333333);
    expect(generate).toHaveBeenCalledTimes(3);
  });

  it("если всё занято — ошибка после N попыток, а не бесконечный цикл", async () => {
    const generate = vi.fn(() => 12345678);
    await expect(pickUniquePublicId(async () => true, generate, 5)).rejects.toThrow();
    expect(generate).toHaveBeenCalledTimes(5);
  });

  it("временный ник — последние 4 цифры", () => {
    expect(tempNickname(37284360)).toBe("Игрок_4360");
  });
});
