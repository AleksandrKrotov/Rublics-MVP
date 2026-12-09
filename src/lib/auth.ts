import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { emailOTP } from "better-auth/plugins";
import { auth as authConfig } from "@/config/economy";
import { db } from "@/lib/db";
import { isDemoMode } from "@/lib/demo/guard";
import { hasLoginConsent } from "@/lib/login-consent";
import { sendLoginCode } from "@/lib/mailer";
import { clearOtpCooldown, reserveOtpSend } from "@/lib/otp-cooldown";
import { clientIpFromHeaders, normalizeEmail, reserveOtpSendQuota } from "@/lib/otp-send-limit";
import { generateUniquePublicId, initNewUser } from "@/lib/registration";

const SEND_OTP_PATH = "/email-otp/send-verification-otp";
const SIGN_IN_OTP_PATH = "/sign-in/email-otp";

export const auth = betterAuth({
  appName: "Рубликс",
  database: prismaAdapter(db, { provider: "postgresql" }),
  // Никаких внешних сервисов: телеметрию Better Auth держим выключенной явно.
  telemetry: { enabled: false },
  // IP клиента для лимитов берётся из X-Forwarded-For (значение по умолчанию).
  // Caddy без trusted_proxies перезаписывает этот заголовок реальным IP клиента,
  // поэтому подделать его нельзя. Приложение наружу не публикуется — только через Caddy.

  user: {
    additionalFields: {
      // Задаётся только сервером при регистрации
      publicId: { type: "number", required: false, input: false },
    },
  },

  databaseHooks: {
    user: {
      create: {
        // Минимум данных: имя и фото не храним (в т. ч. из VK ID).
        before: async (user) => ({
          data: { ...user, name: "", image: null, publicId: await generateUniquePublicId() },
        }),
        after: async (user) => {
          await initNewUser(user.id, (user as typeof user & { publicId: number }).publicId);
        },
      },
    },
  },

  hooks: {
    // Повторная отправка кода на ту же почту — не чаще раза в минуту
    // (встроенный лимит Better Auth считает по IP, а не по почте).
    // Атомарная бронь: параллельные запросы не проскочат паузу.
    before: createAuthMiddleware(async (ctx) => {
      // Демо-стенд: вход только без регистрации (/api/demo/start), коды и письма не отправляются
      if (isDemoMode() && (ctx.path.startsWith("/email-otp") || ctx.path.startsWith("/sign-in"))) {
        throw new APIError("FORBIDDEN", { code: "DEMO_MODE", message: "В демо-версии вход по почте выключен." });
      }
      if (ctx.path !== SEND_OTP_PATH) return;
      // Без трёх галочек экрана входа (документы, персональные данные, 14 лет) код не отправляем.
      // Проверка до брони паузы и счётчиков: отказ ничего не расходует.
      if (!hasLoginConsent(ctx.body)) {
        throw new APIError("BAD_REQUEST", {
          code: "CONSENT_REQUIRED",
          message: "Отметь все три пункта, чтобы получить код.",
        });
      }
      const email = String(ctx.body?.email ?? "").toLowerCase().slice(0, 320);
      const type = String(ctx.body?.type ?? "").slice(0, 32);
      const reservation = await reserveOtpSend(type, email);
      if (!reservation.ok) {
        throw new APIError("TOO_MANY_REQUESTS", {
          code: "RESEND_COOLDOWN",
          message: "Можно запросить новый код через минуту.",
          retryAfter: reservation.waitSeconds,
        });
      }
      // Лимиты на час и сутки — по почте и по IP (auth.otpSendLimits). Текст одинаковый
      // для любой почты: не выдаёт, есть ли аккаунт.
      const ip = clientIpFromHeaders(ctx.request?.headers ?? ctx.headers);
      if (!(await reserveOtpSendQuota(db, normalizeEmail(email), ip))) {
        throw new APIError("TOO_MANY_REQUESTS", {
          code: "SEND_LIMIT",
          message: "Слишком много запросов кода. Попробуй позже.",
        });
      }
    }),
    // Вход по коду удался — пауза защищала неиспользованный код, снимаем её
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== SIGN_IN_OTP_PATH || !ctx.context.newSession) return;
      await clearOtpCooldown("sign-in", String(ctx.body?.email ?? "").toLowerCase().slice(0, 320));
    }),
  },

  plugins: [
    emailOTP({
      otpLength: authConfig.otpLength,
      expiresIn: authConfig.otpTtlSeconds,
      allowedAttempts: authConfig.otpMaxAttempts,
      storeOTP: "hashed",
      rateLimit: {
        window: authConfig.ipRateLimit.windowSeconds,
        max: authConfig.ipRateLimit.max,
      },
      async sendVerificationOTP({ email, otp }) {
        // Не ждём отправку, чтобы время ответа не выдавало, есть ли такой аккаунт
        void sendLoginCode(email, otp).catch((error) => {
          // Только текст ошибки: без почты и кода (mailer убирает из неё адрес)
          console.error("Не удалось отправить код входа:", error instanceof Error ? error.message : "ошибка");
        });
      },
    }),
    nextCookies(), // должен быть последним
  ],
});

export type Session = typeof auth.$Infer.Session;
