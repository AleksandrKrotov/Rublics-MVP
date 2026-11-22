import { checkLoginCodeLogging } from "@/lib/login-code-logging";

/**
 * Вызывается один раз при старте сервера Next.js, до приёма запросов.
 * Проверки конфигурации, при которых запускаться нельзя.
 */
export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const loginCodes = checkLoginCodeLogging();
  if (loginCodes.enabled && !loginCodes.ok) {
    console.error(`\n✖ Сервер не запущен.\n${loginCodes.error}\n`);
    process.exit(1);
  }
}
