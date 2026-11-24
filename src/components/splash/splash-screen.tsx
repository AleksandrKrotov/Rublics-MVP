const CAPTIONS = [
  "Покупай акции",
  "Собирай собственный портфель",
  "Изучай мир инвестиций",
  "Выполняй задания и получай награды",
  "Соревнуйся с друзьями",
];

/**
 * Экран загрузки: растущий график со стрелкой и надписи по очереди.
 * Показывается, пока сервер проверяет игрока; искусственно не задерживается —
 * если загрузка быстрая, пользователь увидит только первую надпись.
 * Анимация чисто на CSS, без JS: не тормозит запуск. Стили — `.splash-*` в globals.css
 * (не CSS-модуль: правило Turbopack для Tailwind в next.config делает *.module.css глобальным).
 * В любой момент видна ровно одна надпись; при «уменьшить движение» — только первая, без анимации.
 */
export function SplashScreen() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Загрузка"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background px-6"
    >
      <p className="mb-10 text-lg font-semibold tracking-wide text-primary">Рубликс</p>

      <svg viewBox="0 0 240 140" className="w-64 max-w-full text-primary" aria-hidden>
        <path
          d="M10 125 H230 M10 15 V125"
          className="stroke-border"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
        <path
          className="splash-area"
          d="M14 118 L52 96 L84 104 L118 70 L148 80 L182 44 L214 28 L214 124 L14 124 Z"
          fill="currentColor"
        />
        <path
          className="splash-line"
          pathLength={1}
          d="M14 118 L52 96 L84 104 L118 70 L148 80 L182 44 L214 28"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <path
          className="splash-arrow"
          d="M200 22 L218 26 L212 43"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </svg>

      <div className="relative mt-10 h-8 w-full max-w-xs text-center">
        {CAPTIONS.map((text, i) => (
          <p
            key={text}
            className="splash-caption absolute inset-x-0 text-lg font-medium"
            style={{ animationDelay: `${i * 1.6}s` }}
          >
            {text}
          </p>
        ))}
      </div>
    </div>
  );
}
