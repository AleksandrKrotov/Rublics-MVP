# Общие пути и обёртка docker compose для скриптов деплоя. Подключается через `source`.
# shellcheck shell=bash

RUBLICS_HOME="${RUBLICS_HOME:-/opt/rublics}"
APP_DIR="${APP_DIR:-$RUBLICS_HOME/app}"
ENV_FILE="${RUBLICS_ENV_FILE:-$RUBLICS_HOME/.env}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/rublics}"
REPO_URL="${REPO_URL:-https://github.com/AleksandrKrotov/Rublics-MVP}"
COMPOSE_FILE="$APP_DIR/deploy/compose.prod.yml"
export RUBLICS_ENV_FILE="$ENV_FILE"

dc() {
  docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"
}

say() { printf '\n==> %s\n' "$*"; }
ok() { printf '  ✔ %s\n' "$*"; }
warn() { printf '  ⚠ %s\n' "$*" >&2; }
die() { printf '\n✖ %s\n' "$*" >&2; exit 1; }

require_env_file() {
  [[ -f "$ENV_FILE" ]] || die "Нет $ENV_FILE. Сначала запустите deploy/init-env.sh."
}

require_docker() {
  docker info >/dev/null 2>&1 || die "Docker недоступен этому пользователю. Если только что выполняли server-setup.sh — выйдите из SSH и зайдите снова (группа docker)."
}
