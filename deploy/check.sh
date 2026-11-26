#!/usr/bin/env bash
# Проверка продакшена: bash deploy/check.sh <почта для тестового письма>
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/lib.sh
source "$SCRIPT_DIR/lib.sh"

EMAIL="${1:-}"
[[ "$EMAIL" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]] || die "Использование: bash $0 <email>"
require_docker
require_env_file

DOMAIN="$(grep -E '^DOMAIN=' "$ENV_FILE" | tail -n1 | cut -d= -f2- | tr -d "'\"")"
[[ -n "$DOMAIN" ]] || die "В $ENV_FILE нет DOMAIN."
FAILED=0
fail() { printf '  ✖ %s\n' "$*" >&2; FAILED=1; }

say "Контейнеры"
running="$(dc ps --status running --services)"
for svc in db app worker caddy; do
  if grep -qx "$svc" <<<"$running"; then ok "$svc запущен"; else fail "$svc не запущен (dc logs $svc)"; fi
done

say "HTTPS https://$DOMAIN"
code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 20 "https://$DOMAIN/login" || true)"
if [[ "$code" == "200" ]]; then ok "Страница входа отвечает 200, сертификат принят curl"; else fail "https://$DOMAIN/login ответил «$code» (000 — нет соединения или сертификат недействителен)"; fi
if cert="$(echo | openssl s_client -connect "$DOMAIN:443" -servername "$DOMAIN" -verify_return_error 2>/dev/null | openssl x509 -noout -issuer -enddate 2>/dev/null)"; then
  ok "Сертификат: $(tr '\n' ' ' <<<"$cert")"
else
  fail "Не удалось проверить сертификат"
fi
loc="$(curl -sS -o /dev/null -w '%{redirect_url}' --max-time 20 "https://www.$DOMAIN/" || true)"
if [[ "$loc" == "https://$DOMAIN/" ]]; then ok "www.$DOMAIN → https://$DOMAIN/"; else fail "www.$DOMAIN не перенаправляет на https://$DOMAIN/ (получено «$loc»)"; fi

say "MOEX ISS изнутри контейнера (issFetch, сертификаты из certs/)"
if dc run --rm --no-deps -T tools pnpm exec tsx scripts/iss-check.ts; then ok "ISS доступен"; else fail "ISS недоступен"; fi

say "Котировки в базе"
stats="$(dc exec -T db sh -c 'psql -X -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tA -F" "' <<'SQL' || true
-- Prisma хранит DateTime как timestamp без зоны в UTC
select count(*),
       count(*) filter (where "syncedAt" > (now() at time zone 'UTC') - interval '30 minutes'),
       coalesce(to_char((max("syncedAt") at time zone 'UTC') at time zone 'Europe/Moscow', 'DD.MM_HH24:MI'), '—')
from quotes;
SQL
)"
read -r total fresh last <<<"${stats:-0 0 —}"
if [[ "${total:-0}" -gt 0 ]]; then
  ok "Котировок: $total, обновлены за 30 минут: $fresh, последняя загрузка: $last МСК"
  [[ "${fresh:-0}" -gt 0 ]] || fail "Свежих котировок нет — смотрите: dc logs --tail 100 worker"
else
  fail "Котировок нет. Сразу после первого запуска подождите 1–2 минуты; иначе: dc logs --tail 100 worker"
fi

say "Тестовое письмо через Postbox на $EMAIL"
if dc run --rm --no-deps -T tools pnpm exec tsx scripts/mail-test.ts "$EMAIL"; then ok "Письмо отправлено — проверьте ящик (и «Спам»)"; else fail "Письмо не отправлено"; fi

if [[ $FAILED -eq 0 ]]; then
  printf '\n✔ Все проверки пройдены.\n'
else
  printf '\n✖ Есть ошибки — см. строки с ✖ выше.\n' >&2
  exit 1
fi
