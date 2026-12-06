#!/usr/bin/env bash
# Первичная настройка сервера (Ubuntu 24.04). Запуск: sudo bash deploy/server-setup.sh
# Можно запускать повторно: каждый шаг проверяет, сделан ли он уже.
set -euo pipefail

APP_USER="rublics"
SWAP_FILE="/swapfile"
SWAP_SIZE="2G"
SSHD_DROPIN="/etc/ssh/sshd_config.d/00-rublics-hardening.conf"

say() { printf '\n==> %s\n' "$*"; }
ok() { printf '  ✔ %s\n' "$*"; }
die() { printf '\n✖ %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "Запустите через sudo: sudo bash $0"
id "$APP_USER" >/dev/null 2>&1 || die "Нет пользователя $APP_USER."
. /etc/os-release
[[ "${ID:-}" == "ubuntu" ]] || die "Скрипт рассчитан на Ubuntu, а здесь ${ID:-неизвестно}."

export DEBIAN_FRONTEND=noninteractive

say "Обновление пакетов (может занять несколько минут)"
apt-get update -q
apt-get -y -q -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold upgrade
apt-get -y -q install ca-certificates curl gnupg git openssl tmux ufw unattended-upgrades cron
ok "Пакеты обновлены"

say "Автоматические обновления безопасности"
cat >/etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF
systemctl enable --now unattended-upgrades >/dev/null
ok "unattended-upgrades включён"

say "SSH: вход только по ключу, root запрещён"
AUTH_KEYS="$(getent passwd "$APP_USER" | cut -d: -f6)/.ssh/authorized_keys"
[[ -s "$AUTH_KEYS" ]] || die "У $APP_USER нет ключей в $AUTH_KEYS — отключать пароли нельзя, иначе потеряете доступ."
# 00- — чтобы наши значения шли раньше 50-cloud-init.conf: sshd берёт первое найденное.
cat >"$SSHD_DROPIN" <<'EOF'
# Создано deploy/server-setup.sh (Рубликс)
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
PubkeyAuthentication yes
EOF
chmod 644 "$SSHD_DROPIN"
if ! sshd -t; then
  rm -f "$SSHD_DROPIN"
  die "sshd -t нашёл ошибку в настройках SSH. Изменения откатены, SSH не перезапускался."
fi
systemctl restart ssh
ok "SSH перезапущен (текущая сессия не прерывается)"

say "Файрвол ufw: 22, 80, 443"
ufw allow 22/tcp >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw --force enable >/dev/null
ok "ufw включён"

say "Swap $SWAP_SIZE"
if swapon --show=NAME --noheadings | grep -qx "$SWAP_FILE"; then
  ok "Swap уже включён"
else
  [[ -f "$SWAP_FILE" ]] || fallocate -l "$SWAP_SIZE" "$SWAP_FILE"
  chmod 600 "$SWAP_FILE"
  mkswap "$SWAP_FILE" >/dev/null
  swapon "$SWAP_FILE"
  ok "Swap включён"
fi
grep -q "^$SWAP_FILE " /etc/fstab || echo "$SWAP_FILE none swap sw 0 0" >>/etc/fstab
echo "vm.swappiness=10" >/etc/sysctl.d/99-rublics-swap.conf
sysctl -q -p /etc/sysctl.d/99-rublics-swap.conf

say "Docker Engine и compose plugin (официальный репозиторий)"
for pkg in docker.io docker-doc docker-compose docker-compose-v2 podman-docker containerd runc; do
  if dpkg -s "$pkg" >/dev/null 2>&1; then apt-get -y -q remove "$pkg"; fi
done
install -m 0755 -d /etc/apt/keyrings
if [[ ! -s /etc/apt/keyrings/docker.asc ]]; then
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
fi
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${UBUNTU_CODENAME:-$VERSION_CODENAME} stable" \
  >/etc/apt/sources.list.d/docker.list
apt-get update -q
apt-get -y -q install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker >/dev/null
ok "$(docker --version)"
ok "$(docker compose version)"

say "Ротация логов Docker"
DAEMON_JSON=/etc/docker/daemon.json
WANT='{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" }
}'
if [[ -f "$DAEMON_JSON" ]] && [[ "$(cat "$DAEMON_JSON")" == "$WANT" ]]; then
  ok "daemon.json уже настроен"
else
  [[ -f "$DAEMON_JSON" ]] && cp "$DAEMON_JSON" "$DAEMON_JSON.bak.$(date +%Y%m%d%H%M%S)"
  printf '%s\n' "$WANT" >"$DAEMON_JSON"
  systemctl restart docker
  ok "Логи контейнеров: до 3 файлов по 10 МБ (действует для новых контейнеров)"
fi

say "Срок хранения journald"
JOURNALD_DROPIN=/etc/systemd/journald.conf.d/rublics.conf
JOURNALD_WANT='# Создано deploy/server-setup.sh (Рубликс): журнал не больше 200 МБ и не дольше 4 недель (docs/data-map.md)
[Journal]
SystemMaxUse=200M
MaxRetentionSec=4week'
if [[ -f "$JOURNALD_DROPIN" ]] && [[ "$(cat "$JOURNALD_DROPIN")" == "$JOURNALD_WANT" ]]; then
  ok "journald уже настроен"
else
  install -d -m 755 /etc/systemd/journald.conf.d
  printf '%s\n' "$JOURNALD_WANT" >"$JOURNALD_DROPIN"
  chmod 644 "$JOURNALD_DROPIN"
  systemctl restart systemd-journald
  ok "journald: до 200 МБ, не дольше 4 недель"
fi

say "Пользователь $APP_USER в группе docker"
usermod -aG docker "$APP_USER"
ok "Готово (подействует после повторного входа по SSH)"

say "Папки"
install -d -m 750 -o "$APP_USER" -g "$APP_USER" /opt/rublics
install -d -m 700 -o "$APP_USER" -g "$APP_USER" /var/backups/rublics
ok "/opt/rublics и /var/backups/rublics"

printf '\n✔ Сервер настроен. Выйдите из SSH (exit) и зайдите снова, чтобы заработала группа docker.\n'
