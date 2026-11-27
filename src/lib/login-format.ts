// Подписи экрана входа (макет «0 · Вход по почте»). Чистые функции — проверяются юнит-тестами.

/** «m•••@mail.ru». */
export function maskEmail(email: string) {
  const at = email.indexOf("@");
  return at > 0 ? `${email.slice(0, 1)}•••${email.slice(at)}` : email;
}

/** Секунды → «0:42», «1:00». */
export function formatCountdown(seconds: number) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
