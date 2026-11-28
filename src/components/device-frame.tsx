// Макет «19 · Главная на экране 1920×1080 рамка телефона»: на широком экране (компьютер) приложение
// показывается в рамке телефона по центру на тёмном фоне. На телефоне обёртки не создают блоков
// (display: contents) — всё как раньше. Стили — `.device-*` в globals.css.
//
// Внутри рамки `.device-viewport` — «окно» приложения: у него transform, поэтому `position: fixed`
// (нижнее меню, модальные окна, сторис, заставка) привязывается к экрану телефона, а не к окну браузера.
// Прокручивается `.device-scroll` (data-app-scroll) — см. `scrollAppToTop`.

/** Абстрактный фон из макета — без смысла, только пятна и линии. */
function Backdrop() {
  return (
    <svg
      className="device-bg"
      viewBox="0 0 1920 1080"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
      focusable="false"
    >
      <defs>
        <radialGradient id="dfP" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#522c80" stopOpacity=".95" />
          <stop offset="1" stopColor="#522c80" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="dfR" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#e9110b" stopOpacity=".75" />
          <stop offset="1" stopColor="#e9110b" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="dfK" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#fce2e1" stopOpacity=".35" />
          <stop offset="1" stopColor="#fce2e1" stopOpacity="0" />
        </radialGradient>
        <pattern id="dfDots" width="32" height="32" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.5" fill="#ffffff" fillOpacity=".09" />
        </pattern>
        <linearGradient id="dfFade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".45" />
        </linearGradient>
      </defs>
      <rect width="1920" height="1080" fill="#120e1a" />
      <circle cx="260" cy="250" r="620" fill="url(#dfP)" />
      <circle cx="1700" cy="860" r="660" fill="url(#dfR)" />
      <circle cx="1560" cy="120" r="420" fill="url(#dfP)" opacity=".7" />
      <circle cx="170" cy="980" r="380" fill="url(#dfK)" />
      <rect width="1920" height="1080" fill="url(#dfDots)" />
      <g fill="none" stroke="#ffffff" strokeOpacity=".10" strokeWidth="2">
        <circle cx="960" cy="540" r="470" />
        <circle cx="960" cy="540" r="640" />
        <circle cx="960" cy="540" r="830" />
        <circle cx="960" cy="540" r="1040" />
      </g>
      <g fill="none" strokeWidth="3" strokeLinecap="round">
        <path d="M-40 720 C 220 560, 420 860, 700 700" stroke="#e9110b" strokeOpacity=".55" />
        <path d="M1240 360 C 1480 200, 1640 480, 1960 300" stroke="#c9b3e6" strokeOpacity=".45" />
      </g>
      <rect x="140" y="140" width="120" height="120" rx="30" fill="#ffffff" fillOpacity=".06" transform="rotate(14 200 200)" />
      <rect x="1640" y="720" width="160" height="160" rx="40" fill="#ffffff" fillOpacity=".06" transform="rotate(-12 1720 800)" />
      <circle cx="1480" cy="940" r="26" fill="#e9110b" fillOpacity=".8" />
      <circle cx="420" cy="130" r="14" fill="#c9b3e6" fillOpacity=".8" />
      <circle cx="1790" cy="210" r="18" fill="#fce2e1" fillOpacity=".7" />
      <circle cx="330" cy="880" r="20" fill="#522c80" />
      <rect width="1920" height="1080" fill="url(#dfFade)" />
    </svg>
  );
}

export function DeviceFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="device-stage" data-testid="device-stage">
      <Backdrop />
      <i className="device-shadow" aria-hidden />
      <div className="device-phone">
        <div className="device-bezel">
          <i className="device-btn device-btn-1" aria-hidden />
          <i className="device-btn device-btn-2" aria-hidden />
          <i className="device-btn device-btn-3" aria-hidden />
          <i className="device-btn device-btn-4" aria-hidden />
          <div className="device-screen" data-testid="device-screen">
            <div className="device-viewport">
              <div className="device-scroll" data-app-scroll>
                {children}
              </div>
            </div>
            <i className="device-home" aria-hidden />
          </div>
          <i className="device-island" aria-hidden />
        </div>
      </div>
    </div>
  );
}
