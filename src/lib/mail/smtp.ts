/**
 * SMTP Yandex Cloud Postbox. Без `server-only`: нужен и скрипту `pnpm mail:test`.
 * Сервер, порт и отправитель — здесь; логин и пароль — только из окружения:
 * SMTP_USER — идентификатор API-ключа, SMTP_PASSWORD — его секретная часть.
 */
import nodemailer, { type Transporter } from "nodemailer";

export const SMTP = {
  host: "postbox.cloud.yandex.net",
  port: 587,
  from: { name: "Рубликс", address: "noreply@rublics.com" },
} as const;

type Env = Record<string, string | undefined>;

export function smtpCredentials(env: Env = process.env) {
  const user = env.SMTP_USER?.trim() ?? "";
  const pass = env.SMTP_PASSWORD?.trim() ?? "";
  return { user, pass };
}

export function createSmtpTransport(env: Env = process.env): Transporter {
  const { user, pass } = smtpCredentials(env);
  return nodemailer.createTransport({
    host: SMTP.host,
    port: SMTP.port,
    secure: false, // 587: соединение без TLS, затем STARTTLS
    requireTLS: true, // без STARTTLS письмо не отправляется
    tls: { servername: SMTP.host, minVersion: "TLSv1.2" },
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

/** Для логов: только код ошибки SMTP, без адресов и текста ответа сервера (там бывает адрес). */
export function smtpErrorSummary(error: unknown): string {
  const e = (error ?? {}) as { code?: unknown; responseCode?: unknown; command?: unknown };
  const parts = [e.code, e.responseCode, e.command].filter((p) => typeof p === "string" || typeof p === "number");
  return parts.length ? parts.join(" ") : "неизвестная ошибка";
}
