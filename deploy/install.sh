#!/usr/bin/env bash
# 사내 서버(Ubuntu LTS)에 처음 한 번 설치합니다. 다시 실행해도 이미 된 단계는 건너뜁니다.
#
#   sudo /opt/it-operations-center/repo/deploy/install.sh
#
# 하는 일: Node.js·PostgreSQL·Nginx 설치 → 서비스 계정·폴더 → DB와 설정 파일 → systemd·Nginx 등록
#          → 백업 예약 → 첫 빌드·실행 → 첫 관리자 계정 → https 켜기(물어봄, 기본 예)
#
# 묻지 않고 설치하려면: sudo ITOPS_HTTPS=yes ITOPS_ADDRS="192.168.0.10 it.company.local" .../install.sh
#   ITOPS_HTTPS=yes|no  https를 켤지 (기본: 물어봄)
#   ITOPS_ADDRS         인증서에 넣을 서버 주소 (기본: 서버 IP와 호스트명 자동)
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

step "1/9 프로그램 설치 (Node.js $NODE_MAJOR, PostgreSQL, Nginx)"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ca-certificates curl git rsync nginx postgresql >/dev/null
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt "$NODE_MAJOR" ]; then
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
echo "  Node.js $(node -v), $(psql --version | head -n1), $(nginx -v 2>&1)"

step "2/9 서비스 계정과 폴더"
id "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --shell /bin/bash "$APP_USER"
mkdir -p "$APP_DIR/releases" "$UPLOAD_DIR" "$BACKUP_DIR"
chown "$APP_USER:$APP_USER" "$APP_DIR" "$APP_DIR/releases" "$UPLOAD_DIR" "$BACKUP_DIR"
chown -R "$APP_USER:$APP_USER" "$REPO_DIR"

step "3/9 데이터베이스와 설정 파일"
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

step "4/9 systemd 서비스 등록"
install -m 644 "$REPO_DIR/deploy/systemd/$SERVICE.service" "/etc/systemd/system/$SERVICE.service"
systemctl daemon-reload
systemctl enable "$SERVICE" >/dev/null

step "5/9 Nginx 설정"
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

step "6/9 매일 백업 예약 (새벽 2시 30분, 30일 보관)"
cat > "/etc/cron.d/$SERVICE-backup" <<EOF
30 2 * * * $APP_USER $APP_DIR/current/deploy/backup.sh >> $BACKUP_DIR/backup.log 2>&1
EOF
chmod 644 "/etc/cron.d/$SERVICE-backup"

step "7/9 첫 빌드와 실행 (몇 분 걸려요)"
bash "$REPO_DIR/deploy/update.sh" --no-fetch

step "8/9 첫 관리자 계정"
HAS_ADMIN="$(runuser -u postgres -- psql -d "$DB_NAME" -tAc "SELECT count(*) FROM staff WHERE role = 'admin' AND active")"
if [ "$HAS_ADMIN" = "0" ]; then
  read -r -p "  관리자 아이디: " ADMIN_ID
  read -r -p "  관리자 이름: " ADMIN_NAME
  cd "$APP_DIR/current"
  runuser -u "$APP_USER" -- env DATABASE_URL="$DATABASE_URL" node scripts/create-admin.mjs "$ADMIN_ID" "$ADMIN_NAME"
else
  echo "  관리자 계정이 이미 있어요."
fi

step "9/9 https 켜기"
HTTPS="${ITOPS_HTTPS:-}"
if [ -z "$HTTPS" ] && grep -q 'listen 443' "/etc/nginx/sites-available/$SERVICE" 2>/dev/null; then
  HTTPS=already
fi
if [ -z "$HTTPS" ]; then
  echo "  https로 접속하면 윈도우 알림을 쓸 수 있고 접속 내용이 암호화돼요."
  echo "  회사 인증서(사내 루트 인증서)를 서버에서 만들고, 직원 PC는 http://서버주소/ca/ 에서 한 번 설치하면 돼요."
  read -r -p "  https를 켤까요? [Y/n]: " HTTPS || true
fi
SCHEME=http
case "${HTTPS:-y}" in
  already)
    SCHEME=https
    echo "  이미 https로 설정돼 있어요. 주소를 바꾸려면 deploy/enable-https.sh 를 다시 실행하세요." ;;
  [Nn]*)
    echo "  건너뜁니다. 나중에 켜려면: sudo $REPO_DIR/deploy/enable-https.sh" ;;
  *)
    # shellcheck disable=SC2086
    if [ -n "${ITOPS_ADDRS:-}" ]; then
      bash "$REPO_DIR/deploy/enable-https.sh" --yes $ITOPS_ADDRS
    elif [ -n "${ITOPS_HTTPS:-}" ]; then
      bash "$REPO_DIR/deploy/enable-https.sh" --yes
    else
      bash "$REPO_DIR/deploy/enable-https.sh"
    fi
    SCHEME=https ;;
esac

ADDR="$(hostname -I | awk '{print $1}')"
echo
echo "✔ 설치 완료"
echo "  직원 화면:   $SCHEME://$ADDR/"
echo "  담당자 화면: $SCHEME://$ADDR/staff"
[ "$SCHEME" = https ] && echo "  직원 PC 인증서 설치: http://$ADDR/ca/"
echo "  업데이트:    sudo $REPO_DIR/deploy/update.sh"
[ "$SCHEME" = http ] && echo "  https 켜기:  sudo $REPO_DIR/deploy/enable-https.sh  (docs/HTTPS.md)"
exit 0
