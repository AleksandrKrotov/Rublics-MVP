/**
 * Проверка доступа к MOEX ISS тем же клиентом, что у worker (issFetch с сертификатами из certs/).
 * На сервере: deploy/check.sh (запускает в контейнере tools).
 */
import { issFetch } from "@/lib/market/iss-tls";

const URL_SBER =
  "https://iss.moex.com/iss/engines/stock/markets/shares/boards/TQBR/securities/SBER.json" +
  "?iss.meta=off&iss.only=securities&securities.columns=SECID,PREVPRICE";

// Без top-level await: скрипт собирается tsx как CommonJS
async function main() {
  try {
    const res = await issFetch(URL_SBER, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { securities?: { data?: unknown[][] } };
    const row = body.securities?.data?.[0];
    if (!row) throw new Error("ответ без данных по SBER");
    console.log(`ISS доступен (TLS с сертификатами Минцифры): ${row[0]} цена закрытия ${row[1]}`);
  } catch (error) {
    console.error(`ISS недоступен: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

void main();
