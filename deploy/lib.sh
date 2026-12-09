# Общие пути и обёртка docker compose для скриптов деплоя. Подключается через `source`.
# shellcheck shell=bash

RUBLICS_HOME="${RUBLICS_HOME:-/opt/rublics}"
APP_DIR="${APP_DIR:-$RUBLICS_HOME/app}"
ENV_FILE="${RUBLICS_ENV_FILE:-$RUBLICS_HOME/.env}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/rublics}"
REPO_URL="${REPO_URL:-https://github.com/AleksandrKrotov/Rublics-MVP}"
COMPOSE_FILE="$APP_DIR/deploy/compose.prod.yml"
export RUBLICS_ENV_FILE="$ENV_FILE"

# Значение переменной из .env (последняя строка KEY=…, без кавычек); нет — пусто.
env_value() {
  [[ -f "$ENV_FILE" ]] || return 0
  local line
  line="$(grep -E "^$1=" "$ENV_FILE" | tail -n1 || true)"
  line="${line#*=}"
  line="${line%\"}"; line="${line#\"}"
  line="${line%\'}"; line="${line#\'}"
  printf '%s' "$line"
}

# Демо-стенд demo.<домен> включён (DEMO_ENABLED=1 в .env; DEPLOY.md, «Демо-стенд»).
demo_enabled() {
  [[ "$(env_value DEMO_ENABLED)" == "1" ]]
}

dc() {
  # С включённым демо его сервисы (профиль compose `demo`) — свои, а не «сироты» для --remove-orphans
  if demo_enabled; then
    COMPOSE_PROFILES=demo docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"
  else
    docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"
  fi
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
