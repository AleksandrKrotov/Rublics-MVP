// Жильё по уровню (макет «15.4 · Новый уровень смена жилья»): какие места под интерьер есть в каждом жилье
// и где они на рисунке (viewBox 393×300, левый верхний угол предмета). Уровни и названия — housing в economy.ts,
// рисунки — src/components/character/housing.tsx. Места нет — предмет интерьера остаётся в инвентаре.
import { housing, housingStageForLevel } from "@/config/economy";
import type { InteriorSlot } from "@/content/wardrobe";

type Spot = { x: number; y: number };

export const housingSpots: Record<number, Partial<Record<InteriorSlot, Spot>>> = {
  // Комната: на диван и торшер места нет
  1: { poster: { x: 262, y: 64 }, plant: { x: 20, y: 186 } },
  2: { poster: { x: 262, y: 64 }, plant: { x: 20, y: 186 }, lamp: { x: 104, y: 126 } },
  3: { poster: { x: 46, y: 110 }, sofa: { x: 14, y: 168 }, lamp: { x: 290, y: 126 }, plant: { x: 334, y: 186 } },
  4: { poster: { x: 236, y: 104 }, sofa: { x: 266, y: 168 }, lamp: { x: 222, y: 126 }, plant: { x: 104, y: 186 } },
  // Пентхаус: стены стеклянные — постер не повесить
  5: { plant: { x: 24, y: 186 }, lamp: { x: 104, y: 126 }, sofa: { x: 262, y: 168 } },
};

export function housingOf(stage: number) {
  return housing.stages.find((s) => s.stage === stage) ?? housing.stages[0];
}

export function housingForLevel(level: number) {
  return housingOf(housingStageForLevel(level));
}

export function fitsHousing(slot: InteriorSlot, stage: number) {
  return Boolean(housingSpots[stage]?.[slot]);
}
