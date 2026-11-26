import "server-only";
import type { Transporter } from "nodemailer";
import { auth as authConfig } from "@/config/economy";
import { checkLoginCodeLogging, checkSmtp } from "@/lib/login-code-logging";
import { loginCodeEmail } from "@/lib/mail/login-code-email";
import { createSmtpTransport, SMTP, smtpErrorSummary } from "@/lib/mail/smtp";

let transport: Transporter | undefined;

/**
 * Письмо с кодом входа через Yandex Cloud Postbox (src/lib/mail/smtp.ts).
 * С LOG_LOGIN_CODES=true на localhost код печатается в лог вместо письма (даже если SMTP задан).
 * Без SMTP (только локально — иначе сервер не стартует, src/instrumentation.ts) в `pnpm dev`
 * код печатается в консоль. Больше нигде ни почта, ни код в логи не попадают.
 */
export async function sendLoginCode(email: string, code: string) {
  const smtp = checkSmtp();
  const flag = checkLoginCodeLogging();
  // LOG_LOGIN_CODES на localhost важнее SMTP: локальный стек и e2e берут код из логов
  // и не шлют настоящих писем на тестовые адреса
  const logOnly = flag.enabled && flag.ok;

  if (smtp.mode !== "smtp" || logOnly) {
    const logAllowed = logOnly || (smtp.mode === "local" && process.env.NODE_ENV !== "production");
    if (!logAllowed) {
      throw new Error("SMTP не настроен: задайте SMTP_USER и SMTP_PASSWORD в .env");
    }
    const minutes = Math.round(authConfig.otpTtlSeconds / 60);
    console.info(`\n[DEV] Код входа для ${email}: ${code} (действует ${minutes} мин)\n`);
    return;
  }

  const message = loginCodeEmail(code, authConfig.otpTtlSeconds);
  transport ??= createSmtpTransport();
  try {
    await transport.sendMail({ from: SMTP.from, to: email, ...message });
  } catch (error) {
    // Ошибку nodemailer целиком не пробрасываем: в ней бывает адрес получателя
    throw new Error(`SMTP: письмо с кодом не отправлено (${smtpErrorSummary(error)})`);
  }
}
