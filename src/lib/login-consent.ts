// Три обязательные галочки экрана входа (макет «0»): документы, персональные данные, «Мне исполнилось 14 лет».
// Клиент шлёт их вместе с запросом кода; сервер без всех трёх код не отправляет (хук в src/lib/auth.ts).
// Общий модуль: без server-only, его импортирует и форма входа.

export const LOGIN_CONSENT = { termsAccepted: true, personalDataAccepted: true, ageConfirmed: true } as const;

/** Все три галочки отмечены (строго true — строки и числа не считаются). */
export function hasLoginConsent(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const b = body as Record<string, unknown>;
  return b.termsAccepted === true && b.personalDataAccepted === true && b.ageConfirmed === true;
}
