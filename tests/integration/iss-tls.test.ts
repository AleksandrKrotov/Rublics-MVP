// Интеграционные тесты с сетью: нужен доступ к iss.moex.com.
// Проверяют, что доверие к сертификату Минцифры есть ТОЛЬКО у клиента ISS.
import https from "node:https";
import { describe, expect, it } from "vitest";
import { fetch as undiciFetch } from "undici";
import { ISS_HOST, issDispatcher, issFetch } from "@/lib/market/iss-tls";
import { fetchCalendar, fetchQuotes } from "@/lib/market/moex";

const URL_ISS = `https://${ISS_HOST}/iss/engines/stock.json?iss.meta=off&iss.only=timetable`;

/** Код ошибки TLS из цепочки причин fetch. */
function tlsCode(error: unknown): string {
  let e = error as { code?: string; cause?: unknown } | undefined;
  while (e) {
    if (e.code && /CERT|SELF_SIGNED|ISSUER/.test(e.code)) return e.code;
    e = e.cause as typeof e;
  }
  return String(error);
}

describe("ISS через отдельный dispatcher с сертификатами Минцифры", () => {
  it("клиент ISS получает данные", async () => {
    const res = await issFetch(URL_ISS);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { timetable: { data: unknown[] } };
    expect(json.timetable.data).toHaveLength(7);

    const calendar = await fetchCalendar();
    expect(Object.keys(calendar?.weekly ?? {})).toHaveLength(7);
    const [sber] = await fetchQuotes("TQBR", ["SBER"]);
    expect(sber.secid).toBe("SBER");
    expect(sber.last).toBeGreaterThan(0);
  });

  it("обычный fetch процесса этому сертификату не доверяет (хранилище не тронуто)", async () => {
    issDispatcher(); // dispatcher ISS уже создан — и всё равно глобальное доверие не расширилось
    await expect(fetch(URL_ISS)).rejects.toSatisfy((e: unknown) => /CERT|SELF_SIGNED|ISSUER/.test(tlsCode(e)));
    // undici без нашего dispatcher — тоже нет
    await expect(undiciFetch(URL_ISS)).rejects.toSatisfy((e: unknown) => /CERT|SELF_SIGNED|ISSUER/.test(tlsCode(e)));
    // node:https со стандартным агентом — тоже нет
    const code = await new Promise<string>((resolve) => {
      https
        .get(URL_ISS, () => resolve("connected"))
        .on("error", (e: NodeJS.ErrnoException) => resolve(e.code ?? e.message));
    });
    expect(code).toMatch(/CERT|SELF_SIGNED|ISSUER/);
  });

  it("клиент ISS не ходит на другие хосты", () => {
    expect(() => issFetch("https://example.com/")).toThrow(/только https:\/\/iss\.moex\.com/);
    expect(() => issFetch("http://iss.moex.com/iss")).toThrow();
    expect(() => issFetch("https://iss.moex.com.evil.ru/iss")).toThrow();
  });
});
