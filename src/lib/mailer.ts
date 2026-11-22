import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { auth as authConfig } from "@/config/economy";
import { checkLoginCodeLogging } from "@/lib/login-code-logging";

function smtpConfigured() {
  return Boolean(process.env.SMTP_HOST);
}

let transport: Transporter | undefined;

function getTransport() {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT || 465);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
        : undefined,
    });
  }
  return transport;
}

/**
 * Письмо с кодом входа. Пока SMTP не настроен, в режиме разработки
 * код печатается в консоль сервера; в продакшен-сборке — только с явным
 * LOG_LOGIN_CODES=true и локальным DOMAIN (локальная проверка Docker-образа).
 * Нелокальный DOMAIN с этим флагом сервер не запустит (src/instrumentation.ts);
 * здесь та же проверка повторяется на всякий случай.
 */
export async function sendLoginCode(email: string, code: string) {
  const minutes = Math.round(authConfig.otpTtlSeconds / 60);

  if (!smtpConfigured()) {
    const flag = checkLoginCodeLogging();
    const logAllowed =
      process.env.NODE_ENV !== "production" || (flag.enabled && flag.ok);
    if (!logAllowed) {
      throw new Error("SMTP не настроен: задайте SMTP_HOST и остальные SMTP_* в .env");
    }
    console.info(`\n[DEV] Код входа для ${email}: ${code} (действует ${minutes} мин)\n`);
    return;
  }

  await getTransport().sendMail({
    from: process.env.SMTP_FROM,
    to: email,
    subject: `Код для входа в Рубликс: ${code}`,
    text: [
      `Твой код для входа в Рубликс: ${code}`,
      "",
      `Код действует ${minutes} минут.`,
      "Если ты не запрашивал(а) код, просто не обращай внимания на это письмо.",
    ].join("\n"),
  });
}
