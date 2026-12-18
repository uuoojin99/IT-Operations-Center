#!/usr/bin/env bash
# 사내 서버(Ubuntu LTS)에 처음 한 번 설치합니다. 다시 실행해도 이미 된 단계는 건너뜁니다.
#
#   sudo /opt/it-operations-center/repo/deploy/install.sh
#
# 하는 일: Node.js·PostgreSQL·Nginx 설치 → 서비스 계정·폴더 → DB와 설정 파일 → systemd·Nginx 등록
#          → 백업 예약 → 첫 빌드·실행 → 첫 관리자 계정
# 이후 업데이트는 deploy/update.sh 를 실행합니다. (docs/SETUP.md)
set -Eeuo pipefail

APP_DIR=/opt/it-operations-center
REPO_DIR="$APP_DIR/repo"
ENV_FILE=/etc/it-operations-center.env
SERVICE=it-operations-center
APP_USER=itops
DB_NAME=itops
UPLOAD_DIR=/var/lib/it-operations-center/uploads
BACKUP_DIR=/var/backups/it-operations-center
NODE_MAJOR=22

if [ "$(id -u)" -ne 0 ]; then
  echo "관리자 권한으로 실행해 주세요: sudo $0" >&2
  exit 1
fi
if [ ! -d "$REPO_DIR/.git" ]; then
  echo "저장소가 $REPO_DIR 에 없어요. docs/SETUP.md 의 1단계(코드 받기)를 먼저 해 주세요." >&2
  exit 1
fi

step() { echo; echo "▶ $*"; }

step "1/8 프로그램 설치 (Node.js $NODE_MAJOR, PostgreSQL, Nginx)"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ca-certificates curl git rsync nginx postgresql >/dev/null
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt "$NODE_MAJOR" ]; then
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
echo "  Node.js $(node -v), $(psql --version | head -n1), $(nginx -v 2>&1)"

step "2/8 서비스 계정과 폴더"
id "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --shell /bin/bash "$APP_USER"
mkdir -p "$APP_DIR/releases" "$UPLOAD_DIR" "$BACKUP_DIR"
chown "$APP_USER:$APP_USER" "$APP_DIR" "$APP_DIR/releases" "$UPLOAD_DIR" "$BACKUP_DIR"
chown -R "$APP_USER:$APP_USER" "$REPO_DIR"

step "3/8 데이터베이스와 설정 파일"
if [ ! -f "$ENV_FILE" ]; then
  DB_PASS="$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 32)"
  cat > "$ENV_FILE" <<EOF
DATABASE_URL=postgres://$APP_USER:$DB_PASS@127.0.0.1:5432/$DB_NAME
UPLOAD_DIR=$UPLOAD_DIR
PORT=3000
COOKIE_SECURE=false
EOF
  chown "$APP_USER:$APP_USER" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  echo "  $ENV_FILE 만듦 (DB 비밀번호는 무작위로 정해 이 파일에만 저장)"
else
  echo "  $ENV_FILE 이 이미 있어 그대로 씁니다."
fi
set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a
DB_PASS="$(echo "$DATABASE_URL" | sed -E 's#^postgres://[^:]+:([^@]+)@.*#\1#')"
systemctl enable --now postgresql >/dev/null
if ! runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_roles WHERE rolname = '$APP_USER'" | grep -q 1; then
  runuser -u postgres -- psql -qc "CREATE ROLE $APP_USER LOGIN PASSWORD '$DB_PASS'"
fi
if ! runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_database WHERE datname = '$DB_NAME'" | grep -q 1; then
  runuser -u postgres -- createdb -O "$APP_USER" "$DB_NAME"
fi

step "4/8 systemd 서비스 등록"
install -m 644 "$REPO_DIR/deploy/systemd/$SERVICE.service" "/etc/systemd/system/$SERVICE.service"
systemctl daemon-reload
systemctl enable "$SERVICE" >/dev/null

step "5/8 Nginx 설정"
NGINX_CONF="/etc/nginx/sites-available/$SERVICE"
if [ ! -f "$NGINX_CONF" ]; then
  read -r -p "  사내 주소 (예: it.company.local, 모르면 엔터): " SERVER_NAME || true
  SERVER_NAME="${SERVER_NAME:-_}"
  sed "s/server_name it.example.local;/server_name $SERVER_NAME;/" "$REPO_DIR/deploy/nginx/$SERVICE.conf" > "$NGINX_CONF"
  ln -sfn "$NGINX_CONF" "/etc/nginx/sites-enabled/$SERVICE"
  # 주소 없이 IP로 접속할 때 이 서비스가 열리도록 기본 사이트를 끕니다.
  [ "$SERVER_NAME" = "_" ] && rm -f /etc/nginx/sites-enabled/default
  echo "  허용할 사내 IP 대역은 $NGINX_CONF 의 allow 줄에서 바꿀 수 있어요."
else
  echo "  $NGINX_CONF 이 이미 있어 그대로 둡니다."
fi
nginx -t -q
systemctl enable --now nginx >/dev/null
systemctl reload nginx

step "6/8 매일 백업 예약 (새벽 2시 30분, 30일 보관)"
cat > "/etc/cron.d/$SERVICE-backup" <<EOF
30 2 * * * $APP_USER $APP_DIR/current/deploy/backup.sh >> $BACKUP_DIR/backup.log 2>&1
EOF
chmod 644 "/etc/cron.d/$SERVICE-backup"

step "7/8 첫 빌드와 실행 (몇 분 걸려요)"
bash "$REPO_DIR/deploy/update.sh" --no-fetch

step "8/8 첫 관리자 계정"
HAS_ADMIN="$(runuser -u postgres -- psql -d "$DB_NAME" -tAc "SELECT count(*) FROM staff WHERE role = 'admin' AND active")"
if [ "$HAS_ADMIN" = "0" ]; then
  read -r -p "  관리자 아이디: " ADMIN_ID
  read -r -p "  관리자 이름: " ADMIN_NAME
  cd "$APP_DIR/current"
  runuser -u "$APP_USER" -- env DATABASE_URL="$DATABASE_URL" node scripts/create-admin.mjs "$ADMIN_ID" "$ADMIN_NAME"
else
  echo "  관리자 계정이 이미 있어요."
fi

echo
echo "✔ 설치 완료"
echo "  직원 화면:   http://$(hostname -I | awk '{print $1}')/"
echo "  담당자 화면: http://$(hostname -I | awk '{print $1}')/staff"
echo "  업데이트:    sudo $REPO_DIR/deploy/update.sh"
echo "  https 켜기:  sudo $REPO_DIR/deploy/enable-https.sh <서버 주소...>  (docs/HTTPS.md)"
