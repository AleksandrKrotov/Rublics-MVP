// Погашенная облигация: дата погашения (из ISS, полночь МСК) наступила. Такие бумаги скрыты из Каталога,
// новые заявки на них не принимаются; в портфеле и истории они остаются.

export function isMatured(instrument: { type: string; maturityDate: Date | null }, now = new Date()): boolean {
  return instrument.type === "BOND" && instrument.maturityDate != null && instrument.maturityDate.getTime() <= now.getTime();
}

export const MATURED_TEXT = "Облигация погашена — заявки на неё больше не принимаются.";
