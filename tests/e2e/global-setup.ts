import { execFileSync } from "node:child_process";
import path from "node:path";
import { BASE, sql } from "./helpers";

const ROOT = path.resolve(__dirname, "../..");

/** Проверяем, что стек запущен и настроен для автотестов, а котировки свежие. */
export default async function globalSetup() {
  const res = await fetch(`${BASE}/login`).catch(() => null);
  if (!res?.ok) {
    throw new Error(`Сайт ${BASE} не отвечает. Запусти стек: docker compose up -d --build`);
  }

  const env = execFileSync("docker", ["compose", "exec", "-T", "app", "printenv"], { cwd: ROOT, encoding: "utf8" });
  for (const flag of ["LOG_LOGIN_CODES=true", "E2E_TEST_HOOKS=true"]) {
    if (!env.includes(flag)) throw new Error(`В .env нужно ${flag} (и пересоздать app: docker compose up -d app)`);
  }

  // Котировки должны быть свежими (worker: во время торгов раз в минуту, вне торгов раз в 15), иначе сделки закрыты
  const fresh = sql(`select count(*) from quotes where "syncedAt" > now() - interval '25 minutes'`)[0];
  if (Number(fresh) === 0) {
    throw new Error("Котировки устарели: проверь worker (docker compose logs worker) и доступ к iss.moex.com");
  }
  sql(`delete from app_state where key = 'e2e_market_override'`);
  // Прогон идёт с одного IP: счётчики отправки кодов прошлых прогонов не должны мешать
  sql(`delete from otp_send_counters`);
}
