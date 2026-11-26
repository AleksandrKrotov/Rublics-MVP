/**
 * Ручная проверка SMTP: pnpm mail:test you@example.ru
 * Отправляет письмо с кодом входа (код ненастоящий, войти им нельзя) через Yandex Cloud Postbox.
 * Нужны SMTP_USER и SMTP_PASSWORD в .env.
 */
import { randomInt } from "node:crypto";
import { auth as authConfig } from "@/config/economy";
import { loginCodeEmail } from "@/lib/mail/login-code-email";
import { createSmtpTransport, SMTP, smtpCredentials, smtpErrorSummary } from "@/lib/mail/smtp";

const to = process.argv[2]?.trim() ?? "";
if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
  console.error("Использование: pnpm mail:test <email>");
  process.exit(1);
}
const { user, pass } = smtpCredentials();
if (!user || !pass) {
  console.error("Задайте SMTP_USER и SMTP_PASSWORD в .env");
  process.exit(1);
}

const code = String(randomInt(0, 10 ** authConfig.otpLength)).padStart(authConfig.otpLength, "0");
const transport = createSmtpTransport();

// Без top-level await: скрипт собирается tsx как CommonJS
async function main() {
  try {
    await transport.verify();
    console.log(`Соединение с ${SMTP.host}:${SMTP.port} (STARTTLS) и вход — ок`);
    const info = await transport.sendMail({ from: SMTP.from, to, ...loginCodeEmail(code, authConfig.otpTtlSeconds) });
    console.log(`Письмо принято сервером: ${info.messageId}`);
  } catch (error) {
    console.error(`Не отправлено: ${smtpErrorSummary(error)}`);
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    transport.close();
  }
}

void main();
