import { setMarketOpen } from "./helpers";

/** Возвращаем биржу к настоящему расписанию. */
export default async function globalTeardown() {
  setMarketOpen(null);
}
