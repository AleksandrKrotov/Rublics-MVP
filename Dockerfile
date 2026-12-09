# syntax=docker/dockerfile:1

FROM node:24-alpine AS base
RUN corepack enable && corepack prepare pnpm@12.21.0 --activate
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# ── Зависимости (+ prisma generate в postinstall) ──
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile

# ── Сборка ──
FROM deps AS builder
COPY . .
# Лимит памяти сборки (deploy/compose.prod.yml передаёт --max-old-space-size для сервера с 4 ГБ).
# ARG виден только при сборке, в образ не попадает.
ARG NODE_OPTIONS
# Better Auth инициализируется при сборке страниц; секрет нужен только чтобы не шуметь в логе.
# Задан только для этой команды — в образ и в рантайм не попадает (там — настоящий из .env).
RUN BETTER_AUTH_SECRET=build-only-placeholder-not-used-at-runtime BETTER_AUTH_URL=http://localhost pnpm build

# ── Миграции и seed: одноразовый сервис `migrate` в compose (основная база, метрики, демо) ──
FROM builder AS migrate
# Демо-стенд (DEMO_ENABLED=1): база rublics_demo, её пользователь, миграции и справочники — scripts/demo-setup.ts
CMD ["sh", "-c", "pnpm prisma migrate deploy && pnpm db:seed && pnpm metrics:setup && pnpm demo:setup"]

# ── Фоновый worker: котировки MOEX ISS и ночной снимок портфелей ──
FROM builder AS worker
ENV NODE_ENV=production
CMD ["pnpm", "exec", "tsx", "src/worker/index.ts"]

# ── Рантайм ──
FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S nodejs && adduser -S nextjs -G nodejs
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
