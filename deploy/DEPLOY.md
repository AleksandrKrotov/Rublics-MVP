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

Спросит `SMTP_USER` и `SMTP_PASSWORD` (ключ Yandex Cloud Postbox) — ввод не отображается, это нормально. Пароль базы и `BETTER_AUTH_SECRET` сгенерирует сам. Увидите «✔ Создан /opt/rublics/.env (права 600)». Повторный запуск ничего не перезапишет.

### 1.4. Сборка и запуск

```bash
tmux new -A -s deploy
```

```bash
bash /opt/rublics/app/deploy/update.sh
```

Собирает образы (10–20 минут), применяет миграции и seed справочников (достижения, бумаги, уроки, новости; тестовых игроков нет), запускает сайт. В конце — таблица контейнеров: `db`, `app`, `worker`, `caddy` в состоянии `Up` / `running` и «✔ Обновление завершено». Сертификат Let's Encrypt Caddy получит сам в первую минуту.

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

Забирает свежий код из GitHub, пересобирает, применяет новые миграции, перезапускает. Сайт недоступен меньше минуты — на перезапуске `app`. Затем `check.sh`, как в п. 1.6.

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

## Что важно знать

- `/opt/rublics/.env` — секреты, права 600. Не копируйте его в чат и в git. `LOG_LOGIN_CODES`, `E2E_TEST_HOOKS`, `DEV_UNLOCK_BONDS` в нём не задавайте: с ними сайт не запустится (и compose всё равно задаёт их пустыми).
- База наружу не открыта. Docker публикует только 80 и 443 (Caddy).
- Бэкапы лежат на том же сервере. Время от времени копируйте свежий файл к себе: на своём компьютере `scp rublics:/var/backups/rublics/rublics-<дата>.sql.gz .`
