# Деплой Рубликс на сервер

Сервер: Ubuntu 24.04, пользователь `rublics`, вход `ssh rublics`. Код — `/opt/rublics/app`, секреты — `/opt/rublics/.env`, бэкапы — `/var/backups/rublics`.

Все команды ниже выполняются **на сервере** (после `ssh rublics`), если не сказано иное.

## tmux: долгие шаги не прервутся при обрыве SSH

Обновление системы и сборка идут 10–20 минут. Запускайте их внутри tmux:

```bash
tmux new -A -s deploy
```

Создаёт сессию `deploy` или подключается к ней, если она уже есть.

- Связь оборвалась — зайдите снова (`ssh rublics`) и выполните ту же команду `tmux new -A -s deploy`: окажетесь там же, команда продолжает работать.
- Выйти из tmux, не останавливая команду: `Ctrl+B`, затем `D`.
- Прокрутить вывод вверх: `Ctrl+B`, затем `[`, стрелки; выход из прокрутки — `Q`.

---

## 1. Первый деплой

### 1.1. Код на сервер

```bash
sudo apt-get update && sudo apt-get install -y git tmux
```

```bash
sudo git clone https://github.com/AleksandrKrotov/Rublics-MVP /tmp/rublics-setup
```

Временная копия, только чтобы запустить настройку сервера (папки `/opt/rublics` ещё нет).

### 1.2. Настройка сервера

```bash
tmux new -A -s deploy
```

```bash
sudo bash /tmp/rublics-setup/deploy/server-setup.sh
```

Обновляет систему, включает автообновления безопасности, файрвол (22, 80, 443), вход по SSH только по ключу, swap 2 ГБ, ставит Docker, ротацию логов, создаёт `/opt/rublics` и `/var/backups/rublics`.

Увидите шаги `==> …` с галочками `✔` и в конце «✔ Сервер настроен». Если скрипт остановился с `✖` — он пишет причину (например, нет SSH-ключа у `rublics` — тогда пароли не отключаются, чтобы вы не потеряли доступ).

**Важно:** не закрывайте текущую сессию, пока не проверите вход в **новом** окне терминала на своём компьютере: `ssh rublics`. Вход должен пройти по ключу, как раньше.

Затем выйдите из tmux и из SSH, чтобы заработала группа `docker`:

```bash
exit
```

(`exit` закрывает tmux-сессию; ещё один `exit` — SSH.) Зайдите снова: `ssh rublics`.

```bash
docker ps
```

Должна быть пустая таблица без ошибки «permission denied».

```bash
sudo rm -rf /tmp/rublics-setup
```

### 1.3. Код и секреты

```bash
git clone https://github.com/AleksandrKrotov/Rublics-MVP /opt/rublics/app
```

```bash
bash /opt/rublics/app/deploy/init-env.sh
```

Спросит `SMTP_USER` и `SMTP_PASSWORD` (ключ Yandex Cloud Postbox) — ввод не отображается, это нормально. Пароль базы, пароли базы метрик и админа Grafana, `BETTER_AUTH_SECRET` сгенерирует сам. Увидите «✔ Создан /opt/rublics/.env (права 600)». Повторный запуск ничего не перезапишет.

### 1.4. Сборка и запуск

```bash
tmux new -A -s deploy
```

```bash
bash /opt/rublics/app/deploy/update.sh
```

Собирает образы (10–20 минут), применяет миграции и seed справочников (достижения, бумаги, уроки, новости; тестовых игроков нет), запускает сайт. В конце — таблица контейнеров: `db`, `app`, `worker`, `grafana`, `caddy` в состоянии `Up` / `running` и «✔ Обновление завершено». Сертификат Let's Encrypt Caddy получит сам в первую минуту.

### 1.5. Бэкапы по расписанию

```bash
bash /opt/rublics/app/deploy/backup.sh --install-cron
```

Ставит в cron: бэкап базы каждый день в 03:00 МСК (хранятся 7 последних) и раз в неделю очистку кэша сборки Docker. Покажет две строки с `# rublics-deploy`.

```bash
bash /opt/rublics/app/deploy/backup.sh
```

Первый бэкап сразу — увидите `✔ /var/backups/rublics/rublics-<дата>.sql.gz`.

### 1.6. Проверка

Подождите 2–3 минуты после запуска (worker загружает котировки), затем:

```bash
bash /opt/rublics/app/deploy/check.sh you@example.ru
```

(подставьте свою почту). Проверяет: контейнеры запущены; https://rublics.com отвечает, сертификат действителен; www перенаправляет на rublics.com; MOEX ISS доступен изнутри контейнера; котировки загружены; отправляет тестовое письмо через Postbox. Должно закончиться «✔ Все проверки пройдены», а письмо — прийти на почту (проверьте «Спам»). Код в письме ненастоящий.

Откройте https://rublics.com в браузере и войдите по коду из письма.

---

## 2. Обновление

```bash
tmux new -A -s deploy
```

```bash
bash /opt/rublics/app/deploy/update.sh
```

Забирает свежий код из GitHub, дописывает в `.env` недостающие сгенерированные пароли (например, метрик и Grafana — существующие строки не трогает и значения не печатает), пересобирает, применяет новые миграции, настраивает базу метрик, перезапускает. Сайт недоступен меньше минуты — на перезапуске `app`. Затем `check.sh`, как в п. 1.6.

---

## 3. Восстановление из бэкапа

```bash
ls -lh /var/backups/rublics
```

Список бэкапов, имя — дата и время в UTC.

```bash
bash /opt/rublics/app/deploy/restore.sh /var/backups/rublics/rublics-2026-11-27_000000.sql.gz
```

(подставьте нужный файл). Попросит написать `ДА`. Сделает свежий бэкап текущей базы, остановит `app` и `worker`, загрузит данные, применит миграции и запустит всё обратно. В конце — «✔ Восстановлено из …».

---

## 4. Логи и состояние

Короткая запись для команд ниже (действует до выхода из SSH):

```bash
alias dc='docker compose --env-file /opt/rublics/.env -f /opt/rublics/app/deploy/compose.prod.yml'
```

```bash
dc ps
```

Состояние контейнеров.

```bash
dc logs -f --tail 100 app
```

Логи сайта (`Ctrl+C` — выйти). Вместо `app`: `worker` — котировки и снимки, `caddy` — HTTPS и сертификаты, `db` — база.

```bash
cat /var/backups/rublics/backup.log
```

Журнал ночных бэкапов.

```bash
df -h /
```

Свободное место на диске.

```bash
dc restart app
```

Перезапустить сайт без пересборки.

---

## 5. Метрики (Grafana)

Дашборды продукта: https://metrics.rublics.com. Что считается и откуда — `docs/metrics.md`. Grafana видит только базу агрегатов `rublics_metrics` (без почты, ников и id игроков), к основной базе доступа у неё нет.

### 5.1. Один раз: DNS

У регистратора домена добавьте A-запись `metrics.rublics.com` → IP сервера (тот же, что у `rublics.com`). После этого Caddy сам получит сертификат. Проверка — https://metrics.rublics.com открывает страницу входа Grafana.

### 5.2. Вход администратора

Логин — `admin`, пароль сгенерирован в `.env`. Посмотреть его (только на сервере, никуда не копируйте):

```bash
grep '^GRAFANA_ADMIN_PASSWORD=' /opt/rublics/.env
```

Пароль из `.env` задаётся при **первом** запуске Grafana; если потом сменить его в интерфейсе, действует новый. Забыли — сброс к значению из `.env`:

```bash
alias dc='docker compose --env-file /opt/rublics/.env -f /opt/rublics/app/deploy/compose.prod.yml'
```

```bash
dc exec grafana sh -c 'grafana cli admin reset-admin-password "$GF_SECURITY_ADMIN_PASSWORD"'
```

Регистрации и анонимного входа нет: учётные записи создаёт только администратор.

### 5.3. Пользователь для коллеги

1. Войдите как `admin` → меню слева **Administration → Users and access → Users** → **New user**.
2. Имя, логин (почта — по желанию), временный пароль → **Create user**.
3. В карточке пользователя: **Organisations** → роль **Viewer** (только просмотр). Не давайте `Admin` и `Editor`.
4. Передайте логин и пароль лично (не в общий чат) и попросите сменить пароль: аватар справа вверху → **Profile → Change password**.

Отключить доступ — там же, **Disable user** или **Delete user**.

### 5.4. Пересчитать метрики вручную

Worker пересчитывает их каждую ночь (01:00 МСК). Сразу после деплоя или чтобы увидеть свежие цифры:

```bash
dc run --rm tools pnpm exec tsx scripts/metrics-refresh.ts
```

Увидите «✔ Метрики пересчитаны на <дата>: игроков N». Повторный запуск безопасен: таблицы заменяются целиком, результат тот же. Время последнего пересчёта — плашка «Данные на» на каждом дашборде.

### 5.5. Обновление дашбордов

Дашборды — файлы `deploy/grafana/dashboards/*.json`; правки в интерфейсе Grafana не сохраняются. Изменили файл → `update.sh` (Grafana перечитывает их раз в минуту). Пометка «Пилот ещё не начался: данные тестовых аккаунтов» исчезнет, когда в `src/config/economy.ts` будет `metrics.pilotStarted: true` и пройдёт пересчёт.

Логи Grafana: `dc logs -f --tail 100 grafana`.

---

## Что важно знать

- `/opt/rublics/.env` — секреты, права 600. Не копируйте его в чат и в git. `LOG_LOGIN_CODES`, `E2E_TEST_HOOKS`, `DEV_UNLOCK_BONDS` в нём не задавайте: с ними сайт не запустится (и compose всё равно задаёт их пустыми).
- База наружу не открыта. Docker публикует только 80 и 443 (Caddy). Grafana — только через Caddy на metrics.rublics.com.
- Бэкап (`backup.sh`) сохраняет основную базу. База метрик `rublics_metrics` в бэкап не входит: она целиком пересчитывается из основной (п. 5.4).
- Бэкапы лежат на том же сервере. Время от времени копируйте свежий файл к себе: на своём компьютере `scp rublics:/var/backups/rublics/rublics-<дата>.sql.gz .`
