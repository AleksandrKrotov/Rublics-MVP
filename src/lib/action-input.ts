import type { z } from "zod";

/** Сообщение для подделанных или испорченных данных в действии — вместо ошибки 500. */
export const BAD_INPUT = "Неверные данные. Обнови страницу и попробуй ещё раз.";

/** safeParse с ответом для клиента: { ok: true, data } или { ok: false, error }. */
export function parseInput<T extends z.ZodType>(schema: T, raw: unknown) {
  const parsed = schema.safeParse(raw);
  return parsed.success
    ? ({ ok: true, data: parsed.data } as const)
    : ({ ok: false, error: BAD_INPUT } as const);
}
