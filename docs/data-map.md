# Карта данных

Какие данные о людях хранит Рубликс и что с ними происходит. Здесь — то, что добавлено вместе с метриками продукта (docs/metrics.md); полная карта по всем таблицам — дополнить.

## Метрики продукта

| Данные | Где | Персональные? | Зачем | Срок и удаление |
|---|---|---|---|---|
| Активные дни игрока: (id игрока, день по Москве) | основная база, `player_active_days` | **Да** — связаны с игроком | DAU / WAU / MAU, удержание, воронка | Удаляются вместе с аккаунтом (каскад от `users`, в том числе через `purgeExpiredAccounts`) |
| Анонимные счётчики: (день, событие `start_open` / `login_open`, число) | основная база, `anonymous_daily_counters` | Нет — без IP, cookie и идентификаторов | Первые шаги воронки (до входа) | Не удаляются (не связаны с человеком) |
| Агрегаты метрик (числа по дням, неделям, когортам и сегментам) | отдельная база `rublics_metrics` | Нет — ни почты, ни ников, ни id | Дашборды Grafana | Пересчитываются целиком каждую ночь: удалённый игрок исчезает из всех чисел при следующем пересчёте |

- Активные дни пишутся при первом запросе игрока за день; при выпуске метрик заполнены один раз из уже имевшихся данных (сессии, регистрация, сделки, заявки, попытки тестов, уроки, стрик).
- Сегменты в агрегатах — уровень и стиль из вступительного опроса. В маленьких группах (несколько человек) число может указывать на конкретного игрока, поэтому доступ к Grafana — только у команды, по личным учётным записям.
- Grafana читает только `rublics_metrics` (пользователь `metrics_reader`); к основной базе у неё доступа нет.

## Cookie и логи

Проверено 06.12.2026 по коду (Better Auth 1.7.27, `src/lib/auth.ts`, `src/proxy.ts`, `deploy/*`) и по ответам локального стека (`curl -i` на `/`, `/start`, `/login`, вход по коду). После проверки сроки хранения сокращены (06.12.2026): очистка данных входа в worker, фильтр логов Caddy, ротация `backup.log` — итог в таблице «Сроки хранения» ниже.

### Cookie

Сайт ставит **одну** cookie — сессию Better Auth, только после успешного входа по коду. Страницы `/`, `/start`, `/login` и анонимный счётчик метрик cookie не ставят (`/api/metrics/hit` вызывается с `credentials: "omit"`). Своих cookie у приложения нет; аналитики и сторонних cookie нет.

| Имя | Что внутри | Срок | Флаги | Зачем |
|---|---|---|---|---|
| `__Secure-better-auth.session_token` (прод, https); локально по http — `better-auth.session_token` | Случайный токен сессии + HMAC-подпись секретом `BETTER_AUTH_SECRET` (`<токен>.<подпись>`). Ни почты, ни id игрока | `Max-Age=604800` — 7 дней; продлевается при активности не чаще раза в сутки (`updateAge` по умолчанию 1 день) | `HttpOnly`, `SameSite=Lax`, `Path=/`; `Secure` и префикс `__Secure-` — когда `BETTER_AUTH_URL` начинается с `https://` (на сервере так) | Вход: по ней сервер находит сессию в таблице `sessions`; `proxy.ts` только смотрит, есть ли она |

Чего нет (и почему): `better-auth.session_data` / `account_data` — только при `session.cookieCache`, он выключен; `better-auth.dont_remember` — только при входе с «не запоминать», у входа по коду такого нет; OAuth-cookie (state) — появятся вместе с VK ID. Настройки `session` и `advanced.cookies` в `src/lib/auth.ts` не заданы — действуют значения Better Auth по умолчанию, перечисленные выше.

Не cookie, но хранится в браузере: `localStorage` — один флаг «подсветка текущего шага дорожки уже показана» (`src/components/learning/trail.tsx`), без данных о человеке.

### Сессии в БД (`sessions`)

- Хранит **IP-адрес и user agent** (`ipAddress`, `userAgent`) — Better Auth заполняет их при входе; локально у всех 2 927 сессий оба поля заполнены. IP берётся из `X-Forwarded-For`, который Caddy перезаписывает реальным IP клиента, — на сервере это настоящий IP игрока.
- Ещё: токен (`token`, в открытом виде — подпись есть только в cookie), `userId`, `expiresAt`, `createdAt`, `updatedAt`.
- Срок жизни — 7 дней от последнего продления (`expiresAt − createdAt` = 7 дней у свежей сессии).
- **Просроченные сессии удаляет worker**: раз в сутки (после `auth.retention.cleanupTimeMsk`, 04:00 МСК) — все сессии, истёкшие больше `auth.retention.sessionKeepDays` (1 день) назад (`cleanupAuthData`, `src/lib/auth-cleanup.ts`). Активные не трогаются. Итог: IP и user agent лежат, пока сессия жива (до 7 дней без активности), плюс не больше 2 суток после истечения (день запаса и до суток до следующего запуска). Раньше Better Auth удалял запись, только когда к нему приходили с этой просроченной cookie, и данные лежали до удаления аккаунта.
- Там же чистятся данные кода входа, хранящиеся по почте без связи с аккаунтом:
  - `verifications` (хеш кода, почта в `identifier`) — Better Auth удаляет после использования; неиспользованные — worker, когда код создан и истёк больше `auth.retention.otpKeepDays` (1 сутки) назад;
  - `otp_cooldowns` (ключ `<тип>:<почта>`, время последней отправки) — снимается после успешного входа; если человек не вошёл — worker через 1 сутки после последней отправки;
  - `otp_send_counters` (почта или IP + окно) — чистятся при следующих отправках и worker'ом раз в сутки: все окна, которые уже закончились (самое длинное — сутки).
- С аккаунтом всё перечисленное удаляется сразу (каскад от `users` и `purgeExpiredAccounts`).

### Логи

Все сервисы пишут в stdout/stderr контейнера; Docker хранит их драйвером `json-file` в `/var/lib/docker/containers/<id>/<id>-json.log`.

| Сервис | Что пишет | IP | Почта | Токены, cookie |
|---|---|---|---|---|
| `app` (Next.js) | Старт сервера, ошибки API и сделок (`console.error` с текстом ошибки), сбои отправки письма (только код ошибки SMTP), ошибки проверки достижений (с внутренним `userId`). Журнала запросов у Next.js в продакшене нет | Нет | Нет. `[DEV] Код входа для <почта>` — только с `LOG_LOGIN_CODES=true`, на сервере сервер с ним не стартует, а `compose.prod.yml` задаёт флаг пустым | Нет |
| `worker` | Котировки, снимки, заявки, выплаты, метрики — счётчики и ошибки | Нет | Нет | Нет |
| `caddy` | **Журнала доступа (access log) нет**: директивы `log` на сайтах в `deploy/Caddyfile` нет. Пишутся служебные события (конфиг, сертификаты) и предупреждения/ошибки проксирования (в основном «aborting with incomplete response», когда клиент закрыл соединение) — в них запрос: метод, хост, URI, порт клиента, заголовки. Глобальный `log default` с `format filter` **удаляет** `remote_ip`, `client_ip`, `User-Agent`, `Referer`, `X-Forwarded-For` (проверено на Caddy 2.11: в записи ошибки этих полей нет); `Cookie` и `Authorization` Caddy заменяет на `REDACTED` | Нет в полях. Фильтр не трогает текст сообщения (`msg`); известное событие с IP в тексте — ошибка TLS-рукопожатия — Caddy пишет на уровне DEBUG, он выключен | Нет | Нет (`REDACTED`) |
| `db` (PostgreSQL) | Старт, контрольные точки, ошибки SQL. В ошибках уникальности `DETAIL` содержит значение ключа — сейчас это внутренние `userId`; при конфликте по `users.email` там была бы почта | Нет | Возможна (см. слева) | Нет |
| `grafana` | Старт, ошибки, входы | Возможен (входы и ошибки) — проверить на сервере | Логины сотрудников, не игроков | — |

**Хранение и ротация** (`deploy/server-setup.sh` → `/etc/docker/daemon.json`): `json-file`, `max-size: 10m`, `max-file: 3` — до **30 МБ на контейнер**, ротация по размеру, а не по времени. Срок в днях зависит от трафика; когда `update.sh` пересоздаёт контейнер (новый образ или конфиг — обычно `app`, `worker`, `migrate`; `caddy` и `db` — редко), его логи удаляются. В `compose.prod.yml` своих настроек `logging` нет — действует `daemon.json`.

Прочие файлы: `/var/backups/rublics/backup.log` — журнал бэкапов из cron (без данных игроков); `deploy/backup.sh` раз в 7 дней сдвигает его в `backup.log.1…3` (копия + обрезка, cron пишет дальше в тот же файл) — хранится не больше 4 недель; сами бэкапы (`rublics-*.sql.gz`, последние 7) содержат всю основную базу, включая `sessions` с IP.

### Что проверить на сервере (системные логи Ubuntu)

Выполнять после `ssh rublics`.

1. Ротация Docker действительно включена:
   ```bash
   cat /etc/docker/daemon.json && docker info --format '{{.LoggingDriver}}'
   ```
   ```bash
   sudo du -sh /var/lib/docker/containers/*/*-json.log
   ```
2. Нет ли IP в логах Caddy (после обновления Caddyfile счёт новых строк — 0; старые строки уйдут с ротацией или пересозданием контейнера) и сколько дней логи покрывают:
   ```bash
   docker compose --env-file /opt/rublics/.env -f /opt/rublics/app/deploy/compose.prod.yml logs --timestamps caddy | grep -c remote_ip
   ```
   ```bash
   docker compose --env-file /opt/rublics/.env -f /opt/rublics/app/deploy/compose.prod.yml logs --timestamps caddy | head -1
   ```
3. Нет ли почты и кодов в логах приложения:
   ```bash
   docker compose --env-file /opt/rublics/.env -f /opt/rublics/app/deploy/compose.prod.yml logs app worker db grafana | grep -cE '[A-Za-z0-9._-]+@[A-Za-z0-9.-]+\.[a-z]{2,}'
   ```
   ```bash
   docker compose --env-file /opt/rublics/.env -f /opt/rublics/app/deploy/compose.prod.yml logs app | grep -c 'Код входа'
   ```
4. Что пишет Grafana при входе (IP, логин):
   ```bash
   docker compose --env-file /opt/rublics/.env -f /opt/rublics/app/deploy/compose.prod.yml logs grafana | grep -iE 'login|auth' | tail -5
   ```
5. journald — размер и срок хранения (`deploy/server-setup.sh` ставит до 200 МБ и 4 недели; без него — до 10% диска, без срока):
   ```bash
   journalctl --disk-usage && grep -vE '^#|^$' /etc/systemd/journald.conf /etc/systemd/journald.conf.d/*.conf 2>/dev/null
   ```
6. SSH-входы с IP администраторов и сканеров — `auth.log`, ротация logrotate:
   ```bash
   sudo ls -lh /var/log/auth.log* && cat /etc/logrotate.d/rsyslog
   ```
7. Блокировки файрвола (IP источников) — `ufw.log`, тот же logrotate:
   ```bash
   sudo ufw status verbose | head -3 && sudo ls -lh /var/log/ufw.log*
   ```
8. Прочее: syslog (cron), автообновления, журнал бэкапов:
   ```bash
   sudo ls -lh /var/log/syslog* /var/log/unattended-upgrades/ && ls -lh /var/backups/rublics/backup.log*
   ```
9. Ротация, которую настраивает logrotate (по умолчанию в Ubuntu — еженедельно, 4 недели для `auth.log`/`syslog`):
   ```bash
   cat /etc/logrotate.conf && ls /etc/logrotate.d/
   ```

### Сроки хранения

| Данные | Где | Срок | Кто удаляет |
|---|---|---|---|
| Cookie сессии | браузер | 7 дней от последнего продления | браузер; выход — сразу |
| Сессия (токен, IP, user agent) | `sessions` | пока активна (7 дней без активности) + до 2 суток после истечения | worker раз в сутки (`auth.retention.sessionKeepDays` = 1); аккаунт — каскадом |
| Код входа (хеш, почта) | `verifications` | 10 минут жизни; неиспользованный — до 2 суток | Better Auth после входа; worker (`otpKeepDays` = 1) |
| Пауза между письмами (почта, время) | `otp_cooldowns` | до входа; без входа — до 2 суток | вход; worker (`otpKeepDays` = 1) |
| Счётчики отправки (почта или IP) | `otp_send_counters` | окно (час или сутки) + до суток | следующая отправка; worker — прошедшие окна |
| Логи контейнеров (`app`, `worker`, `db`, `caddy`, `grafana`) | Docker `json-file` | до 30 МБ на контейнер (3 × 10 МБ), по размеру; при пересоздании контейнера — удаляются | Docker; IP в логах Caddy не пишется |
| Журнал бэкапов | `/var/backups/rublics/backup.log*` | до 4 недель | `deploy/backup.sh` (`LOG_WEEKS`) |
| Бэкапы базы (вся база, в т. ч. `sessions`) | `/var/backups/rublics/rublics-*.sql.gz` | 7 последних (неделя) | `deploy/backup.sh` (`KEEP`) |
| Системный журнал journald | `/var/log/journal` | до 200 МБ и не дольше 4 недель (`SystemMaxUse=200M`, `MaxRetentionSec=4week` в `/etc/systemd/journald.conf.d/rublics.conf`) | journald; настройку ставит `deploy/server-setup.sh` |
| Системные логи (`auth.log`, `ufw.log`, `syslog`) | сервер | по настройкам Ubuntu (см. «Что проверить на сервере», п. 6–9) | logrotate |
