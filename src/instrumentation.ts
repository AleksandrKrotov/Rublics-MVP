import { checkDevUnlockBonds, checkLoginCodeLogging, checkSmtp, checkTestHooks } from "@/lib/login-code-logging";

/**
 * Вызывается один раз при старте сервера Next.js, до приёма запросов.
 * Проверки конфигурации, при которых запускаться нельзя.
 */
export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  for (const check of [checkLoginCodeLogging(), checkTestHooks(), checkDevUnlockBonds()]) {
    if (check.enabled && !check.ok) {
      console.error(`\n✖ Сервер не запущен.\n${check.error}\n`);
      process.exit(1);
    }
  }

  const smtp = checkSmtp();
  if (smtp.mode === "error") {
    console.error(`\n✖ Сервер не запущен.\n${smtp.error}\n`);
    process.exit(1);
  }
}
