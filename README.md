# Рубликс

Веб-MVP образовательного биржевого симулятора для подростков 14+.
Next.js + PostgreSQL + Prisma + Better Auth, всё запускается через Docker Compose.

## Запуск через Docker (локально)

Нужен Docker Desktop или OrbStack.

1. Создай `.env` из примера:

   ```bash
   cp .env.example .env
   ```

   и поменяй в нём значения для локального запуска:

   ```dotenv
   POSTGRES_PASSWORD=rublics
   DOMAIN=http://localhost          # Caddy отдаёт сайт по HTTP, без сертификата
   BETTER_AUTH_URL=http://localhost
   BETTER_AUTH_SECRET=...           # openssl rand -base64 32
   LOG_LOGIN_CODES=true             # пока нет SMTP: код входа пишется в логи app
   ```

2. Собери и запусти:

   ```bash
   docker compose up -d --build
   ```

   Поднимутся четыре сервиса:

   | Сервис    | Что делает                                                       |
   |-----------|------------------------------------------------------------------|
   | `db`      | PostgreSQL 16, данные в томе `pgdata`                            |
   | `migrate` | применяет миграции Prisma и seed (достижения, компании) и завершается |
   | `app`     | приложение Next.js (порт наружу не открыт)                        |
   | `worker`  | котировки MOEX ISS раз в 5 минут и ночной снимок портфелей (один экземпляр) |
   | `caddy`   | прокси на портах 80/443                                          |

   Миграции и seed применяются сами при каждом запуске; seed можно запускать повторно.

3. Открой http://localhost. Код для входа — в логах приложения:

   ```bash
   docker compose logs app | grep "Код входа"
   ```

### Полезные команды

```bash
docker compose ps                       # статус сервисов
docker compose logs -f app              # логи приложения
docker compose logs -f worker           # загрузка котировок и снимки портфелей
docker compose up -d --build app        # пересобрать после изменений в коде
docker compose run --rm migrate         # повторно применить миграции и seed
docker compose exec db psql -U rublics  # консоль базы
docker compose down                     # остановить (данные в томе сохраняются)
docker compose down -v                  # остановить и УДАЛИТЬ базу
```

## Сервер (VPS)

Тот же `docker compose up -d --build`, но в `.env`:

- `DOMAIN=rublics.ru` — домен без схемы: Caddy сам получит сертификат Let's Encrypt (DNS домена должен смотреть на сервер, порты 80 и 443 открыты);
- `BETTER_AUTH_URL=https://rublics.ru`;
- `ACME_EMAIL` — почта для уведомлений о сертификате;
- `SMTP_*` — российский SMTP для писем с кодом;
- **`LOG_LOGIN_CODES` не ставить** — иначе коды входа окажутся в логах. Защита: с этим флагом приложение не запустится, если `DOMAIN` (или `BETTER_AUTH_URL`) — не localhost, и напишет причину в `docker compose logs app`;
- надёжный `POSTGRES_PASSWORD` и свой `BETTER_AUTH_SECRET`.

## Разработка без Docker-приложения

Приложение — через `pnpm dev`, база — в Docker:

```bash
docker compose -f compose.dev.yml up -d   # Postgres на 127.0.0.1:5432
pnpm install
pnpm db:deploy && pnpm db:seed
pnpm worker                               # котировки MOEX ISS (в отдельном терминале)
pnpm dev                                  # http://localhost:3000
```

Для `pnpm dev` в `.env.local` задай `BETTER_AUTH_URL=http://localhost:3000` (Next.js читает его поверх `.env`).
Код входа без SMTP печатается в консоль `pnpm dev`.

Перед коммитом: `pnpm lint && pnpm typecheck && pnpm build`.

Правила и решения проекта — в [CLAUDE.md](CLAUDE.md).
