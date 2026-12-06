# Нагрузочный тест (k6)

Только стейджинг `https://staging.rublics.com` (копия прод-сервера: 2 vCPU с квотой 50%, 4 ГБ RAM, Docker Compose + Caddy).
k6 запускается с ноутбука, игроки и сессии создаются на сервере скриптом.

| Файл | Что это |
|---|---|
| `scripts/loadtest-seed.ts` | игроки `lt_0001…` с пройденным онбордингом, 100 000 рубликов и готовой сессией; `--cleanup` — удалить |
| `loadtest/scenario.js` | реалистичная нагрузка: разгон до 300 за 2 мин, 5 мин на 300, спад; пороги p95 < 1 с, ошибок < 1% |
| `loadtest/stress.js` | ступени 50 → 100 → 200 → 300 → 500 → 800 по 2 мин; стоп при ошибках > 5% или p95 > 3 с |
| `loadtest/lib.js` | путь игрока и метрики |
| `loadtest/tokens.json` | cookie сессий (создаёт seed; в `.gitignore`) |

Путь игрока (паузы 2–5 с между шагами): Главная (+ `GET /api/achievements/notifications`) → Портфель `/market` →
Каталог → бумага `/market/<SECID>` (+ `GET /api/market/<SECID>/bars?tf=day`) → Обучение `/learn` → урок
`/learn/lesson/money-and-inflation` → покупка 1 лота и продажа его же (`POST /api/orders`) → Профиль.
Котировки MOEX ISS тест не трогает: цены и свечи отдаёт наша БД, к ISS ходит только worker (как обычно, раз в минуту).

## Почему вход без почты и что с лимитами

- k6 не пройдёт вход по коду из письма, поэтому seed пишет сессии прямо в таблицу `sessions` и подписывает cookie
  тем же способом, что Better Auth (`<токен>.<HMAC-SHA256 от BETTER_AUTH_SECRET>`). Защита:
  без `LOADTEST_ALLOW=1` скрипт не работает, при `DOMAIN` или `BETTER_AUTH_URL` = `rublics.com` — не работает ни с каким флагом
  (`src/lib/loadtest-guard.ts`, юнит-тест `tests/unit/loadtest-guard.test.ts`).
- **Лимитов по IP на страницы и наше API нет.** Единственный лимит по IP — у Better Auth, и только на `/api/auth/*`
  (код входа и т. п.); сценарий туда не ходит. Поэтому в приложении ничего не ослаблено и `LOADTEST_ALLOW` нужен
  только seed-скрипту — в `.env` приложения его не добавляйте. Лимиты отправки кодов не тронуты.
- Ограничение на игрока одно: не больше `orders.maxActive` активных *отложенных* заявок; сценарий шлёт только рыночные.

## 0. Установка k6 (macOS)

```bash
brew install k6
```

```bash
k6 version
```

## 1. Подготовка стейджинга

Скрипт попадает в образ `rublics-worker` при сборке, поэтому сначала обновите стейджинг на версию с этим кодом
(как обычно, `deploy/update.sh`). Дальше — на сервере стейджинга, команды `dc` — из `deploy/lib.sh`
(`source /opt/rublics/app/deploy/lib.sh`).

Создать 800 игроков (хватает и на stress; для scenario достаточно 300). Сессии живут 7 дней, повторный запуск
заменяет их новыми и не дублирует игроков:

```bash
mkdir -p /opt/rublics/loadtest && dc run --rm -e LOADTEST_ALLOW=1 -v /opt/rublics/loadtest:/app/loadtest tools pnpm exec tsx scripts/loadtest-seed.ts --count 800
```

Забрать файл на ноутбук (в корне репозитория). В нём действующие сессии — не пересылайте его и удалите после теста:

```bash
scp staging:/opt/rublics/loadtest/tokens.json loadtest/tokens.json
```

После тестов — удалить всех `lt_*` со всеми данными (сделки, журнал, сессии — каскадом) и файл на сервере:

```bash
dc run --rm -e LOADTEST_ALLOW=1 -v /opt/rublics/loadtest:/app/loadtest tools pnpm exec tsx scripts/loadtest-seed.ts --cleanup
```

```bash
rm -f loadtest/tokens.json
```

## 2. Запуск с ноутбука

Запускайте **во время торгов** (будни 07:00–23:50 МСК, выходные 10:00–19:00): при закрытой бирже заявки получают
409 `MARKET_CLOSED` — это не ошибка, но и нагрузки сделками нет (видно по `orders_filled` = 0 и `orders_rejected_409`).
Без сделок вообще — `-e TRADE=0`.

Реалистичный сценарий (~8 мин):

```bash
K6_WEB_DASHBOARD=true K6_WEB_DASHBOARD_EXPORT=loadtest/report-scenario.html k6 run --summary-export loadtest/summary-scenario.json loadtest/scenario.js
```

Поиск предела (~13 мин, если не остановится раньше):

```bash
K6_WEB_DASHBOARD=true K6_WEB_DASHBOARD_EXPORT=loadtest/report-stress.html k6 run --summary-export loadtest/summary-stress.json loadtest/stress.js
```

Пока идёт тест, живой дашборд — http://127.0.0.1:5665; HTML-отчёт сохранится в `loadtest/report-*.html` по окончании.

Параметры (`-e ИМЯ=значение`): `BASE_URL` (по умолчанию — из tokens.json), `PEAK` (пик scenario, 300),
`STEPS` (ступени stress, `50,100,200,300,500,800`), `SECIDS` (бумаги для сделок, `SBER,GAZP,MOEX,T,X5`), `TRADE=0`.

Перед стартом `setup()` проверяет первую сессию (`GET /market` должен вернуть 200) и останавливает тест,
если cookie не принята (истекла, другой `BETTER_AUTH_SECRET`, другой адрес). Ответ 307 на любой странице
в ходе теста — тоже ошибка: значит, сессия не принята.

Ноутбук тоже упирается: на 800 VU держите его на проводе/хорошем Wi-Fi и смотрите в итогах k6 на
`http_req_blocked` и `http_req_connecting` — если они растут, узкое место на стороне клиента, а не сервера.

## 3. Что смотреть на сервере во время теста

Контейнеры — CPU (с квотой 50% две vCPU дают потолок ~100% в сумме), память, сеть:

```bash
docker stats
```

Хост целиком — загрузка ядер, steal, память и swap:

```bash
htop
```

Сколько соединений держит PostgreSQL:

```bash
dc exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "select state, count(*) from pg_stat_activity group by state"'
```

Ошибки приложения и Caddy (502/504 при перегрузке):

```bash
dc logs -f --since 5m app caddy
```

## 4. Как читать результат

**В терминале** (итоги k6):
- `http_reqs` — всего запросов и средний RPS за тест;
- `http_req_duration` — p95 по всем запросам; рядом ✓/✗ порога;
- `page_duration`, `api_portfolio_duration`, `orders_duration` — то же по типам: страницы, API (уведомления, график), заявки;
- `http_req_failed` — доля ошибок (409 на заявках ошибкой не считается);
- `checks` — какие проверки падали (например, `security: 200`);
- `orders_filled` / `orders_rejected_409` — сколько сделок прошло и сколько отклонено штатно.

**В HTML-отчёте** (`loadtest/report-*.html`, вкладка Overview):
- **Максимум RPS** — график *HTTP Request Rate*: пиковое значение. Для stress важнее «полка»: VU растут ступенями,
  а RPS перестаёт расти — это предел пропускной способности.
- **p95** — график *HTTP Request Duration* (линия p95). Вкладка *Timings* — разбивка по фазам: рост `waiting`
  (TTFB) — тормозит сервер, рост `blocked`/`connecting` — соединения (Caddy или ноутбук).
- **Момент деградации** — совместите три графика по времени: VUs, RPS и p95. Деградация — первая ступень, где
  p95 заметно растёт, а RPS отстаёт от числа VU (или появляются ошибки на *HTTP Request Failed*). Предел сервера —
  предыдущая ступень: столько одновременных игроков он держит с запасом.
- Stress остановился сам (`thresholds on metrics ... have been crossed`) — смотрите, на какой ступени
  (время остановки ÷ 2 мин). Порог считается по всему тесту с начала, поэтому срабатывает с опозданием:
  точный момент деградации — по графикам, а не по времени остановки.

Сравнивайте с `docker stats` в тот же момент: CPU `app` у потолка — упёрлись в Next.js; CPU `db` или число
активных соединений растёт — в базу; память у предела 4 ГБ — смотрите `dc logs app` на OOM.

Запомнить для отчёта: пиковый RPS, p95 на 300 игроках, ступень деградации, что упёрлось (app / db / сеть).
