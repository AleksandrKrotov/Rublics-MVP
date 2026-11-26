#!/usr/bin/env bash
# Восстановление базы из бэкапа: bash deploy/restore.sh /var/backups/rublics/rublics-<дата>.sql.gz
# Текущие данные базы будут ЗАМЕНЕНЫ данными из файла. Перед этим делается свежий бэкап.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/lib.sh
source "$SCRIPT_DIR/lib.sh"

FILE="${1:-}"
[[ -n "$FILE" ]] || die "Укажите файл: bash $0 $BACKUP_DIR/rublics-<дата>.sql.gz  (список: ls -lh $BACKUP_DIR)"
[[ -f "$FILE" ]] || die "Нет файла $FILE."
require_docker
require_env_file
gzip -t "$FILE" || die "Файл повреждён: $FILE."

printf 'База будет заменена данными из %s.\nНапишите ДА, чтобы продолжить: ' "$FILE"
read -r answer </dev/tty
[[ "$answer" == "ДА" ]] || die "Отменено."

say "Свежий бэкап текущей базы (на всякий случай)"
bash "$SCRIPT_DIR/backup.sh"

say "Останавливаю приложение и worker"
dc stop app worker

say "Восстановление"
dc up -d --wait db
gunzip -c "$FILE" | dc exec -T db sh -c 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null
ok "Данные загружены"

say "Миграции (если бэкап старше кода) и запуск"
dc run --rm migrate
dc up -d --no-deps app worker caddy
dc ps
printf '\n✔ Восстановлено из %s\n' "$FILE"
