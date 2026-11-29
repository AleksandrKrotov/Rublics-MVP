// Жильё за персонажем (макеты «13.4», «15.4»): фон шапки профиля — SVG из простых фигур, viewBox 393×300.
// Стадии и уровни — housing в economy.ts, места под интерьер — src/content/housing.ts.
// Интерьер (надетые предметы гардероба) рисуется в своих местах; нет места — предмет не рисуется.
import { housingSpots } from "@/content/housing";
import { findItem, type InteriorSlot } from "@/content/wardrobe";

function Floor({ wall, floor, line }: { wall: string; floor: string; line: string }) {
  return (
    <>
      <rect width="393" height="300" fill={wall} />
      <rect y="232" width="393" height="68" fill={floor} />
      <rect y="228" width="393" height="8" fill="#fff" />
      <path d="M0 252h393M0 270h393M0 288h393" stroke={line} strokeWidth="1.5" />
    </>
  );
}

function Room() {
  return (
    <>
      <Floor wall="#f6ecd8" floor="#c9ad86" line="#b79a73" />
      <rect x="40" y="48" width="88" height="86" rx="8" fill="#fff" />
      <rect x="47" y="55" width="74" height="72" rx="4" fill="#cfe6ff" />
      <path d="M84 55v72M47 91h74" stroke="#fff" strokeWidth="4" />
      <circle cx="102" cy="76" r="8" fill="#ffd95a" />
      {/* Коробки после переезда */}
      <rect x="300" y="194" width="52" height="40" rx="4" fill="#d9b98c" />
      <rect x="318" y="172" width="40" height="26" rx="4" fill="#e6c9a0" />
      <path d="M300 206h52M318 182h40" stroke="#b79a73" strokeWidth="2" />
      <ellipse cx="196" cy="272" rx="70" ry="9" fill="#e9110b" opacity=".18" />
    </>
  );
}

function Studio() {
  return (
    <>
      <Floor wall="#eef3ea" floor="#cfb08a" line="#bb9a72" />
      <rect x="28" y="40" width="144" height="132" rx="10" fill="#fff" />
      <rect x="36" y="48" width="128" height="116" rx="6" fill="#cfe6ff" />
      <path d="M100 48v116M36 106h128" stroke="#fff" strokeWidth="4" />
      <circle cx="140" cy="76" r="11" fill="#ffd95a" />
      <rect x="300" y="146" width="74" height="88" rx="6" fill="#fff" />
      <path d="M300 176h74M300 206h74" stroke="#d4d4cf" strokeWidth="3" />
      <rect x="308" y="154" width="8" height="20" rx="2" fill="#e9110b" />
      <rect x="318" y="158" width="8" height="16" rx="2" fill="#3b82f6" />
      <rect x="330" y="184" width="22" height="20" rx="3" fill="#ffca04" />
      <rect x="310" y="212" width="10" height="20" rx="2" fill="#522c80" />
      <ellipse cx="196" cy="274" rx="90" ry="10" fill="#4fae6b" opacity=".2" />
    </>
  );
}

function Apartment() {
  return (
    <>
      <Floor wall="#e8eef7" floor="#d5cfc4" line="#c2bbae" />
      <rect x="214" y="40" width="152" height="140" rx="10" fill="#fff" />
      <rect x="222" y="48" width="136" height="124" rx="6" fill="#bcd5f2" />
      <rect x="228" y="116" width="22" height="56" fill="#7a8fb0" />
      <rect x="254" y="94" width="26" height="78" fill="#5f7599" />
      <rect x="284" y="128" width="20" height="44" fill="#7a8fb0" />
      <rect x="308" y="106" width="28" height="66" fill="#5f7599" />
      <path d="M290 48v124M222 110h136" stroke="#fff" strokeWidth="4" />
      <rect x="30" y="86" width="120" height="8" rx="4" fill="#fff" />
      <rect x="40" y="64" width="12" height="22" rx="2" fill="#e9110b" />
      <rect x="54" y="70" width="12" height="16" rx="2" fill="#1d4ed8" />
      <rect x="70" y="66" width="12" height="20" rx="2" fill="#ffca04" />
      <ellipse cx="196" cy="276" rx="100" ry="12" fill="#fff" opacity=".6" />
    </>
  );
}

function Garden() {
  return (
    <>
      <Floor wall="#efe9f6" floor="#d9b98c" line="#c9a574" />
      <rect x="22" y="44" width="150" height="146" rx="12" fill="#fff" />
      <rect x="30" y="52" width="134" height="130" rx="8" fill="#cfe6ff" />
      <circle cx="140" cy="84" r="14" fill="#ffd95a" />
      <path d="M30 150q36-32 76-8t58-6v46H30z" fill="#8fd19e" />
      <path d="M30 166q50-20 134 0v16H30z" fill="#6fbf86" />
      <rect x="68" y="128" width="6" height="36" fill="#8a5a3b" />
      <circle cx="71" cy="120" r="19" fill="#4fae6b" />
      <path d="M97 52v130M30 117h134" stroke="#fff" strokeWidth="5" />
      <rect x="12" y="38" width="15" height="154" rx="6" fill="#522c80" opacity=".9" />
      <rect x="167" y="38" width="15" height="154" rx="6" fill="#522c80" opacity=".9" />
      <rect x="214" y="78" width="150" height="8" rx="4" fill="#fff" />
      <rect x="226" y="58" width="10" height="20" rx="2" fill="#e9110b" />
      <rect x="238" y="62" width="10" height="16" rx="2" fill="#3b82f6" />
      <rect x="250" y="56" width="10" height="22" rx="2" fill="#ffca04" />
      <circle cx="342" cy="68" r="10" fill="#4fae6b" />
      <rect x="336" y="68" width="12" height="10" rx="2" fill="#fff" />
      <ellipse cx="196" cy="276" rx="118" ry="13" fill="#fce2e1" opacity=".9" />
    </>
  );
}

function Penthouse() {
  return (
    <>
      <rect width="393" height="300" fill="#1f2440" />
      <rect y="16" width="393" height="212" fill="#2b3566" />
      <circle cx="320" cy="58" r="16" fill="#fff1b8" />
      <rect x="14" y="120" width="40" height="108" fill="#3d4a80" />
      <rect x="62" y="92" width="34" height="136" fill="#4f5d99" />
      <rect x="104" y="138" width="44" height="90" fill="#3d4a80" />
      <rect x="236" y="110" width="38" height="118" fill="#4f5d99" />
      <rect x="282" y="146" width="46" height="82" fill="#3d4a80" />
      <rect x="336" y="104" width="40" height="124" fill="#4f5d99" />
      <g fill="#ffd95a" opacity=".85">
        <rect x="70" y="102" width="6" height="6" />
        <rect x="82" y="118" width="6" height="6" />
        <rect x="22" y="134" width="6" height="6" />
        <rect x="246" y="122" width="6" height="6" />
        <rect x="258" y="140" width="6" height="6" />
        <rect x="346" y="116" width="6" height="6" />
        <rect x="292" y="160" width="6" height="6" />
      </g>
      <path d="M98 16v212M196 16v212M294 16v212" stroke="#fff" strokeWidth="3" opacity=".35" />
      <rect y="228" width="393" height="72" fill="#6b4f3a" />
      <rect y="224" width="393" height="6" fill="#d4d4cf" />
      <path d="M0 252h393M0 272h393M0 290h393" stroke="#5a4130" strokeWidth="1.5" />
      <ellipse cx="196" cy="276" rx="120" ry="13" fill="#ede7f5" opacity=".45" />
    </>
  );
}

const BACKGROUNDS: Record<number, () => React.ReactElement> = { 1: Room, 2: Studio, 3: Apartment, 4: Garden, 5: Penthouse };

function InteriorArt({ slot, color }: { slot: InteriorSlot; color: string }) {
  switch (slot) {
    case "poster":
      return (
        <>
          <rect width="46" height="56" rx="6" fill="#fff" stroke="#d4d4cf" strokeWidth="2" />
          <rect x="7" y="7" width="32" height="42" rx="3" fill="#1f2440" />
          <path d="M23 13c5 5 6 13 4 22h-8c-2-9-1-17 4-22z" fill="#fff" />
          <path d="M19 33l-4 7h6zM27 33l4 7h-6z" fill={color} />
          <circle cx="23" cy="23" r="2.5" fill="#3b82f6" />
          <path d="M20 36h6l-3 8z" fill="#ffca04" />
        </>
      );
    case "plant":
      return (
        <>
          <ellipse cx="9" cy="18" rx="6" ry="14" fill={color} />
          <ellipse cx="21" cy="16" rx="6" ry="16" fill="#3d9a5a" />
          <ellipse cx="15" cy="10" rx="5" ry="11" fill="#5cbf78" />
          <rect x="2" y="28" width="26" height="22" rx="5" fill="#c96a3d" />
        </>
      );
    case "lamp":
      return (
        <>
          <circle cx="13" cy="34" r="24" fill={color} opacity=".25" />
          <path d="M13 28v80" stroke="#333" strokeWidth="3" />
          <path d="M1 30l6-26h12l6 26z" fill={color} />
          <rect x="4" y="106" width="18" height="4" rx="2" fill="#333" />
        </>
      );
    case "sofa":
      return (
        <>
          <rect x="8" width="108" height="46" rx="14" fill={color} />
          <rect y="26" width="124" height="34" rx="12" fill={color} />
          <rect y="26" width="124" height="34" rx="12" fill="#fff" opacity=".14" />
          <rect x="20" y="8" width="30" height="20" rx="8" fill="#fff" opacity=".25" />
          <rect x="10" y="60" width="6" height="8" fill="#333" />
          <rect x="108" y="60" width="6" height="8" fill="#333" />
        </>
      );
  }
}

export function HousingScene({
  stage,
  interior = {},
  className = "absolute inset-0 size-full",
}: {
  stage: number;
  /** Надетый интерьер: слот → код предмета. */
  interior?: Partial<Record<InteriorSlot, string>>;
  className?: string;
}) {
  const Bg = BACKGROUNDS[stage] ?? Room;
  const spots = housingSpots[stage] ?? {};
  return (
    <svg viewBox="0 0 393 300" preserveAspectRatio="xMidYMid slice" aria-hidden className={className} data-testid={`housing-${stage}`}>
      <Bg />
      {(Object.entries(interior) as [InteriorSlot, string][]).map(([slot, code]) => {
        const spot = spots[slot];
        const item = findItem(code);
        if (!spot || !item) return null;
        return (
          <g key={slot} transform={`translate(${spot.x} ${spot.y})`} data-testid={`interior-${code}`}>
            <InteriorArt slot={slot} color={item.color} />
          </g>
        );
      })}
    </svg>
  );
}
