// Клиентский сигнал «могли появиться новые достижения»: после урока, теста, квеста или сделки
// тост «Новая ачивка» (AchievementToast) сразу проверяет новые уведомления.
export const ACHIEVEMENTS_EVENT = "rublics:achievements";

export function announceAchievements() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(ACHIEVEMENTS_EVENT));
}
