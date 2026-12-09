#!/usr/bin/env bash
# Создаёт /opt/rublics/.env из deploy/env.production.template.
# Запуск от пользователя rublics (без sudo): bash deploy/init-env.sh
# Если .env уже есть — существующие строки не трогает, только дописывает недостающие генерируемые секреты
# (пароли базы метрик, админа Grafana, базы и сессий демо-стенда). Секреты не печатает. Запускается и из update.sh.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/lib.sh
source "$SCRIPT_DIR/lib.sh"

TEMPLATE="$SCRIPT_DIR/env.production.template"
[[ -f "$TEMPLATE" ]] || die "Нет шаблона $TEMPLATE."

command -v openssl >/dev/null || die "Нет openssl (его ставит server-setup.sh)."

# Секреты, которые скрипт генерирует сам (hex — безопасно внутри URL подключения к базе)
GENERATED_KEYS=(METRICS_WRITER_PASSWORD METRICS_READER_PASSWORD GRAFANA_ADMIN_PASSWORD DEMO_DB_PASSWORD DEMO_BETTER_AUTH_SECRET)

if [[ -e "$ENV_FILE" ]]; then
  added=()
  for key in "${GENERATED_KEYS[@]}"; do
    if ! grep -qE "^${key}=.+" "$ENV_FILE"; then
      grep -qE "^${key}=" "$ENV_FILE" && die "В $ENV_FILE пустая строка ${key}= — удалите её и запустите скрипт снова."
      [[ -z "$(tail -c1 "$ENV_FILE")" ]] || printf '\n' >>"$ENV_FILE"
      printf "%s='%s'\n" "$key" "$(openssl rand -hex 24)" >>"$ENV_FILE"
      added+=("$key")
    fi
  done
  if ((${#added[@]})); then
    printf '✔ В %s дописаны: %s (значения не показываются).\n' "$ENV_FILE" "${added[*]}"
  else
    printf '✔ %s уже существует и полон — не трогаю.\n' "$ENV_FILE"
  fi
  exit 0
fi
[[ -d "$(dirname "$ENV_FILE")" ]] || die "Нет папки $(dirname "$ENV_FILE") (её создаёт server-setup.sh)."

# Значения без кавычек и переводов строк: .env читают docker compose и Caddy.
read_secret() {
  local prompt="$1" value=""
  while :; do
    read -r -s -p "$prompt" value </dev/tty
    printf '\n' >/dev/tty
    if [[ -z "$value" ]]; then
      printf '  Пусто — введите ещё раз.\n' >/dev/tty
    elif [[ "$value" == *"'"* || "$value" =~ [[:space:]] ]]; then
      printf '  Значение не должно содержать пробелы и апострофы — проверьте и введите ещё раз.\n' >/dev/tty
    else
      break
    fi
  done
  printf '%s' "$value"
}

echo "Ключ Yandex Cloud Postbox (ввод не отображается):"
SMTP_USER_VALUE="$(read_secret '  SMTP_USER (идентификатор API-ключа): ')"
SMTP_PASSWORD_VALUE="$(read_secret '  SMTP_PASSWORD (секретная часть ключа): ')"

# hex — безопасно внутри DATABASE_URL без экранирования
POSTGRES_PASSWORD_VALUE="$(openssl rand -hex 24)"
BETTER_AUTH_SECRET_VALUE="$(openssl rand -base64 32)"

umask 077
TMP="$(mktemp "$(dirname "$ENV_FILE")/.env.XXXXXX")"
trap 'rm -f "$TMP"' EXIT

while IFS= read -r line || [[ -n "$line" ]]; do
  case "$line" in
    POSTGRES_PASSWORD=*) printf "POSTGRES_PASSWORD='%s'\n" "$POSTGRES_PASSWORD_VALUE" ;;
    BETTER_AUTH_SECRET=*) printf "BETTER_AUTH_SECRET='%s'\n" "$BETTER_AUTH_SECRET_VALUE" ;;
    SMTP_USER=*) printf "SMTP_USER='%s'\n" "$SMTP_USER_VALUE" ;;
    SMTP_PASSWORD=*) printf "SMTP_PASSWORD='%s'\n" "$SMTP_PASSWORD_VALUE" ;;
    METRICS_WRITER_PASSWORD=* | METRICS_READER_PASSWORD=* | GRAFANA_ADMIN_PASSWORD=* | DEMO_DB_PASSWORD=* | DEMO_BETTER_AUTH_SECRET=*)
      printf "%s='%s'\n" "${line%%=*}" "$(openssl rand -hex 24)" ;;
    *) printf '%s\n' "$line" ;;
  esac
done <"$TEMPLATE" >"$TMP"

chmod 600 "$TMP"
mv "$TMP" "$ENV_FILE"
trap - EXIT

printf '✔ Создан %s (права 600). Пароли БД, метрик, Grafana, демо и BETTER_AUTH_SECRET сгенерированы.\n' "$ENV_FILE"
