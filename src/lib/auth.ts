import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { emailOTP } from "better-auth/plugins";
import { auth as authConfig } from "@/config/economy";
import { db } from "@/lib/db";
import { sendLoginCode } from "@/lib/mailer";
import { generateUniquePublicId, initNewUser } from "@/lib/registration";

const SEND_OTP_PATH = "/email-otp/send-verification-otp";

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
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== SEND_OTP_PATH) return;
      const email = String(ctx.body?.email ?? "").toLowerCase();
      const type = String(ctx.body?.type ?? "");
      const last = await db.verification.findFirst({
        where: { identifier: `${type}-otp-${email}` },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      });
      if (!last) return;
      const waitMs = authConfig.otpResendCooldownSeconds * 1000 - (Date.now() - last.createdAt.getTime());
      if (waitMs > 0) {
        const seconds = Math.ceil(waitMs / 1000);
        throw new APIError("TOO_MANY_REQUESTS", {
          code: "RESEND_COOLDOWN",
          message: `Новый код можно запросить через ${seconds} сек.`,
          retryAfter: seconds,
        });
      }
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
          console.error("Не удалось отправить код входа", error);
        });
      },
    }),
    nextCookies(), // должен быть последним
  ],
});

export type Session = typeof auth.$Infer.Session;
