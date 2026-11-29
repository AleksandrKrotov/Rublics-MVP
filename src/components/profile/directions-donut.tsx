// Структура портфеля по направлениям (макеты «13.2», «14.2»): кольцо и подписи с долями в процентах.
import { sectorIdByName, SECTORS } from "@/content/companies/sectors";
import { conicStops } from "@/lib/portfolio/analytics-math";
import { BONDS_DIRECTION } from "@/lib/profile/strength";

const FALLBACK = ["#a3a3a3", "#c4b5d9", "#000000", "#3b82f6"];

/** Цвет направления: отрасль — цвет сектора из макета «7», облигации — зелёный (макет «13.2»). */
function directionColors(labels: string[]) {
  let i = 0;
  return labels.map((l) => {
    if (l === BONDS_DIRECTION) return "#22c55e";
    const id = sectorIdByName(l);
    return id ? SECTORS[id].bg : FALLBACK[i++ % FALLBACK.length];
  });
}

export const pct0 = (share: number) => `${Math.round(share * 100)}%`;

export function DirectionsDonut({ directions }: { directions: { label: string; share: number }[] }) {
  const colors = directionColors(directions.map((d) => d.label));
  return (
    <div className="flex items-center gap-4">
      <span
        aria-hidden
        className="relative size-[112px] flex-none rounded-full"
        style={{ background: `conic-gradient(${conicStops(directions.map((d) => d.share), colors).join(", ")})` }}
      >
        <span className="absolute inset-[18px] rounded-full bg-white" />
      </span>
      <ul className="flex flex-1 flex-col gap-2.5">
        {directions.map((d, i) => (
          <li key={d.label} className="flex items-center gap-2 text-sm">
            <i className="block size-2.5 flex-none rounded-[3px]" style={{ background: colors[i] }} />
            <span className="flex-1">{d.label}</span>
            <span className="font-semibold">{pct0(d.share)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
