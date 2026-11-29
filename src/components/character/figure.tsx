// Персонаж из простых фигур (макет «15.3 · Создание персонажа»). Цвета — из образа (src/content/character.ts),
// поверх — надетые предметы гардероба (outfit, src/lib/wardrobe/rules.ts → outfitColors). Комната редактора —
// первое жильё (src/components/character/housing.tsx).
import { HousingScene } from "@/components/character/housing";
import { lookColors, type Look } from "@/content/character";
import { findItem } from "@/content/wardrobe";
import { outfitColors, type OutfitColors } from "@/lib/wardrobe/rules";

/** Головной убор и аксессуар — поверх головы. */
function Extras({ outfit }: { outfit: OutfitColors }) {
  const head = outfit.head ? findItem(outfit.head) : undefined;
  const acc = outfit.accessory ? findItem(outfit.accessory) : undefined;
  return (
    <>
      {head?.code === "cap_red" && (
        <g data-testid="wear-cap_red">
          <path d="M37 33c0-13 10-21 23-21s23 8 23 21z" fill={head.color} />
          <rect x="58" y="28" width="34" height="7" rx="3.5" fill={head.color} />
          <rect x="58" y="28" width="34" height="7" rx="3.5" fill="#000" opacity=".15" />
          <circle cx="60" cy="13" r="2.5" fill={head.color} />
        </g>
      )}
      {head?.code === "beanie_blue" && (
        <g data-testid="wear-beanie_blue">
          <path d="M37 33c0-14 10-22 23-22s23 8 23 22z" fill={head.color} />
          <rect x="35" y="27" width="50" height="10" rx="5" fill={head.color} />
          <rect x="35" y="27" width="50" height="10" rx="5" fill="#000" opacity=".15" />
          <circle cx="60" cy="10" r="5" fill="#fff" />
        </g>
      )}
      {acc?.code === "glasses_round" && (
        <g data-testid="wear-glasses_round" fill="#fff" fillOpacity=".25" stroke={acc.color} strokeWidth="2">
          <circle cx="51" cy="41" r="6" />
          <circle cx="69" cy="41" r="6" />
          <path d="M57 41h6" fill="none" />
        </g>
      )}
      {acc?.code === "headphones" && (
        <g data-testid="wear-headphones">
          <path d="M37 40a23 23 0 0146 0" stroke={acc.color} strokeWidth="4" fill="none" />
          <rect x="31" y="34" width="10" height="15" rx="4" fill={acc.color} />
          <rect x="79" y="34" width="10" height="15" rx="4" fill={acc.color} />
        </g>
      )}
    </>
  );
}

function Head({ skin, hair }: { skin: string; hair: string }) {
  return (
    <>
      <rect x="52" y="54" width="16" height="16" rx="6" fill={skin} />
      <circle cx="38" cy="40" r="4.5" fill={skin} />
      <circle cx="82" cy="40" r="4.5" fill={skin} />
      <circle cx="60" cy="38" r="22" fill={skin} />
      <path d="M37 37c-1-15 9-24 23-24s24 9 23 24c-4-7-9-11-14-11-9 0-18 1-32 11z" fill={hair} />
      <circle cx="52" cy="41" r="2.3" fill="#222" />
      <circle cx="68" cy="41" r="2.3" fill="#222" />
      <path d="M54 49q6 5 12 0" stroke="#222" strokeWidth="2" fill="none" strokeLinecap="round" />
      <circle cx="47" cy="47" r="3" fill="#e9110b" opacity=".12" />
      <circle cx="73" cy="47" r="3" fill="#e9110b" opacity=".12" />
    </>
  );
}

/** Персонаж во весь рост. */
export function CharacterFigure({
  look,
  outfit,
  width = 114,
  label = "Твой персонаж",
}: {
  look: Look;
  outfit?: OutfitColors;
  width?: number;
  label?: string;
}) {
  const wear = outfit ?? outfitColors(null);
  const { skin, hair } = lookColors(look);
  const top = wear.top ?? lookColors(look).top;
  const { bottom, shoes } = wear;
  return (
    <svg viewBox="0 0 120 232" width={width} height={(width * 232) / 120} role="img" aria-label={label} className="block" data-testid="character-figure">
      <ellipse cx="60" cy="224" rx="32" ry="5" fill="#000" opacity=".12" />
      <rect x="38" y="206" width="27" height="14" rx="7" fill={shoes} />
      <rect x="55" y="206" width="27" height="14" rx="7" fill={shoes} />
      {shoes.toLowerCase() === "#ffffff" ? null : <path d="M40 216h23M57 216h23" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".8" />}
      <rect x="40" y="126" width="19" height="86" rx="9" fill={bottom} />
      <rect x="61" y="126" width="19" height="86" rx="9" fill={bottom} />
      <rect x="40" y="120" width="40" height="26" rx="8" fill={bottom} />
      <rect x="20" y="72" width="16" height="68" rx="8" fill={top} />
      <rect x="84" y="72" width="16" height="68" rx="8" fill={top} />
      <circle cx="28" cy="144" r="7" fill={skin} />
      <circle cx="92" cy="144" r="7" fill={skin} />
      <rect x="33" y="64" width="54" height="78" rx="20" fill={top} />
      <rect x="46" y="112" width="28" height="15" rx="6" fill="#000" opacity=".1" />
      <path d="M52 70v22M68 70v22" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".7" />
      <Head skin={skin} hair={hair} />
      <Extras outfit={wear} />
    </svg>
  );
}

/** Аватар — голова и плечи (кружок в карточках). */
export function CharacterFace({ look, outfit, size = 40 }: { look: Look; outfit?: OutfitColors; size?: number }) {
  const wear = outfit ?? outfitColors(null);
  const { skin, hair } = lookColors(look);
  const top = wear.top ?? lookColors(look).top;
  return (
    <svg viewBox="22 2 76 76" width={size} height={size} role="img" aria-label="Аватар" className="block">
      <rect x="20" y="72" width="16" height="68" rx="8" fill={top} />
      <rect x="84" y="72" width="16" height="68" rx="8" fill={top} />
      <rect x="33" y="64" width="54" height="40" rx="20" fill={top} />
      <Head skin={skin} hair={hair} />
      <Extras outfit={wear} />
    </svg>
  );
}

/** Комната за персонажем (макет «15.3») — первое жильё без интерьера. Растягивается на ширину контейнера. */
export function CharacterRoom() {
  return <HousingScene stage={1} />;
}
