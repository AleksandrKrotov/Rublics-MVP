#!/usr/bin/env bash
# Деплой и обновление: git pull → секреты → сборка → миграции, seed справочников и база метрик → запуск → очистка.
# Запуск от rublics: bash /opt/rublics/app/deploy/update.sh   (лучше внутри tmux: сборка ~10–20 минут)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/lib.sh
source "$SCRIPT_DIR/lib.sh"

require_docker
require_env_file

say "Код из GitHub"
if [[ -d "$APP_DIR/.git" ]]; then
  git -C "$APP_DIR" pull --ff-only
else
  git clone "$REPO_URL" "$APP_DIR"
fi
ok "Версия: $(git -C "$APP_DIR" log -1 --format='%h %s')"

say "Секреты"
# Дописывает в .env недостающие генерируемые пароли (метрики, Grafana); существующие строки не трогает
bash "$SCRIPT_DIR/init-env.sh"

# По одному образу: параллельная сборка трёх целей на 4 ГБ RAM может упереться в память.
# Общая стадия builder собирается один раз, следующие берут её из кэша.
say "Сборка образов (долго; это нормально)"
for svc in migrate worker app; do
  printf '  — %s\n' "$svc"
  dc build "$svc"
done
ok "Образы собраны"

say "База"
dc up -d --wait db
ok "Postgres запущен"

say "Миграции и seed справочников (достижения, бумаги, обучение, новости; без игроков)"
dc run --rm migrate
ok "Миграции применены"

say "Запуск приложения, worker, Grafana и Caddy"
dc up -d --no-deps --remove-orphans app worker grafana caddy
ok "Запущено"

say "Очистка старых образов"
docker image prune -f >/dev/null
ok "Готово"

dc ps
printf '\n✔ Обновление завершено. Проверка: bash %s/check.sh <ваша почта>\n' "$SCRIPT_DIR"
