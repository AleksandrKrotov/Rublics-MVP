#!/usr/bin/env bash
# Бэкап базы: pg_dump | gzip в /var/backups/rublics, хранятся последние 7.
#   bash deploy/backup.sh                  — сделать бэкап сейчас
#   bash deploy/backup.sh --install-cron   — поставить в cron (бэкап каждый день, очистка кэша сборки раз в неделю)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/lib.sh
source "$SCRIPT_DIR/lib.sh"

KEEP=7
CRON_MARK="# rublics-deploy"

install_cron() {
  local script="$APP_DIR/deploy/backup.sh" current
  current="$(crontab -l 2>/dev/null || true)"
  {
    printf '%s\n' "$current" | grep -v -- "$CRON_MARK" | sed '/^$/d' || true
    # Время сервера — UTC: 00:00 UTC = 03:00 МСК (ночной снимок worker — в 00:30 МСК, раньше)
    echo "0 0 * * * bash $script >> $BACKUP_DIR/backup.log 2>&1 $CRON_MARK"
    # Воскресенье 01:00 UTC: кэш сборки Docker старше недели
    echo "0 1 * * 0 docker builder prune -f --filter until=168h >> $BACKUP_DIR/backup.log 2>&1 $CRON_MARK"
  } | crontab -
  ok "cron установлен:"
  crontab -l | grep -- "$CRON_MARK"
}

if [[ "${1:-}" == "--install-cron" ]]; then
  install_cron
  exit 0
fi

require_docker
require_env_file
[[ -d "$BACKUP_DIR" ]] || die "Нет папки $BACKUP_DIR (её создаёт server-setup.sh)."

umask 077
STAMP="$(date -u +%Y-%m-%d_%H%M%S)"
OUT="$BACKUP_DIR/rublics-$STAMP.sql.gz"
TMP="$OUT.part"
trap 'rm -f "$TMP"' EXIT

printf '[%s] Бэкап базы…\n' "$(date -u '+%F %T UTC')"
# Пользователь и база — из окружения контейнера db, пароль не нужен (локальный сокет)
dc exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner' | gzip -9 >"$TMP"
gzip -t "$TMP"
mv "$TMP" "$OUT"
trap - EXIT
printf '  ✔ %s (%s)\n' "$OUT" "$(du -h "$OUT" | cut -f1)"

# Оставляем последние $KEEP (имена с датой сортируются по времени)
mapfile -t old < <(find "$BACKUP_DIR" -maxdepth 1 -name 'rublics-*.sql.gz' -printf '%f\n' | sort -r | tail -n +$((KEEP + 1)))
for f in "${old[@]}"; do
  rm -f -- "$BACKUP_DIR/$f"
  printf '  удалён старый %s\n' "$f"
done
