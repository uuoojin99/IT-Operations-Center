#!/usr/bin/env bash
# 새 버전으로 업데이트합니다. 서버는 이 명령을 실행할 때만 GitHub에 연결합니다.
#
#   sudo /opt/it-operations-center/repo/deploy/update.sh              # GitHub main의 최신 버전
#   sudo /opt/it-operations-center/repo/deploy/update.sh v1.2.0       # 특정 태그·브랜치·커밋
#   sudo /opt/it-operations-center/repo/deploy/update.sh --no-fetch   # 이미 받아 둔 코드 그대로 (설치 때 사용)
#   sudo /opt/it-operations-center/repo/deploy/update.sh --rollback   # 바로 전 버전으로 되돌리기
#
# 순서: 코드 받기 → 새 폴더에 설치·빌드 → DB 변경 적용 → 현재 버전 교체 → 재시작 → 응답 확인
# DB 변경까지 실패하면 지금 돌고 있는 버전은 그대로 둡니다. 새 버전이 응답하지 않으면 이전 버전으로 되돌립니다.
set -Eeuo pipefail

APP_DIR=/opt/it-operations-center
REPO_DIR="$APP_DIR/repo"
ENV_FILE=/etc/it-operations-center.env
SERVICE=it-operations-center
APP_USER=itops
KEEP=5

if [ "$(id -u)" -ne 0 ]; then
  echo "관리자 권한으로 실행해 주세요: sudo $0 $*" >&2
  exit 1
fi

# 코드를 받으면 이 파일도 바뀌므로, 임시 복사본으로 다시 실행합니다.
if [ -z "${ITOPS_UPDATE_COPY:-}" ]; then
  tmp="$(mktemp /tmp/itops-update.XXXXXX.sh)"
  cp "$0" "$tmp"
  chmod 700 "$tmp"
  ITOPS_UPDATE_COPY="$tmp" exec bash "$tmp" "$@"
fi
trap 'rm -f "$ITOPS_UPDATE_COPY"' EXIT
trap 'echo "✖ 업데이트를 멈췄어요. 지금 돌고 있는 버전은 그대로예요." >&2' ERR

as_app() { runuser -u "$APP_USER" -- "$@"; }

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a
PORT="${PORT:-3000}"

health() {
  for _ in $(seq 1 30); do
    if curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  return 1
}

switch_to() {
  ln -sfn "$1" "$APP_DIR/current.tmp"
  mv -Tf "$APP_DIR/current.tmp" "$APP_DIR/current"
  systemctl restart "$SERVICE"
}

PREV="$(readlink -f "$APP_DIR/current" 2>/dev/null || true)"

if [ "${1:-}" = "--rollback" ]; then
  TARGET="$(ls -1dt "$APP_DIR"/releases/* 2>/dev/null | grep -vx "$PREV" | head -n 1 || true)"
  if [ -z "$TARGET" ]; then
    echo "되돌릴 이전 버전이 없어요." >&2
    exit 1
  fi
  echo "▶ 이전 버전으로 되돌립니다: $(basename "$TARGET")"
  echo "  (DB 변경은 되돌리지 않습니다. DB 구조가 바뀐 버전이면 백업으로 복구해야 할 수 있어요.)"
  switch_to "$TARGET"
  health && echo "✔ 되돌리기 완료" || { echo "✖ 이전 버전도 응답하지 않아요. journalctl -u $SERVICE 로 확인해 주세요." >&2; exit 1; }
  exit 0
fi

if [ "${1:-}" != "--no-fetch" ]; then
  REF="${1:-main}"
  echo "▶ GitHub에서 코드 받기: $REF"
  as_app git -C "$REPO_DIR" fetch --tags --prune origin
  # 서버의 코드 폴더는 받기 전용이라, 혹시 바뀐 파일이 있어도 GitHub 내용으로 덮어씁니다.
  if as_app git -C "$REPO_DIR" rev-parse --verify --quiet "origin/$REF" >/dev/null; then
    as_app git -C "$REPO_DIR" checkout --quiet --force --detach "origin/$REF"
  else
    as_app git -C "$REPO_DIR" checkout --quiet --force --detach "$REF"
  fi
  as_app git -C "$REPO_DIR" clean -fdq
fi

SHA="$(as_app git -C "$REPO_DIR" rev-parse --short HEAD)"
CURRENT_SHA="$(cat "$PREV/.release-sha" 2>/dev/null || true)"
if [ "${1:-}" != "--no-fetch" ] && [ "$SHA" = "$CURRENT_SHA" ]; then
  echo "이미 최신 버전이에요 ($SHA)."
  exit 0
fi

RELEASE="$(date +%Y%m%d-%H%M%S)-$SHA"
NEW="$APP_DIR/releases/$RELEASE"
echo "▶ 새 버전 준비: $RELEASE"
as_app mkdir -p "$NEW"
as_app rsync -a --delete --exclude .git --exclude node_modules --exclude .next "$REPO_DIR/" "$NEW/"
echo "$SHA" | as_app tee "$NEW/.release-sha" >/dev/null

cleanup_failed() {
  echo "✖ 업데이트를 멈췄어요. 지금 돌고 있는 버전은 그대로예요." >&2
  rm -rf "$NEW"
}
trap 'cleanup_failed' ERR

cd "$NEW"
as_app env HOME="/home/$APP_USER" npm ci --no-audit --no-fund
as_app env HOME="/home/$APP_USER" npm run build

echo "▶ DB 변경 적용"
as_app env HOME="/home/$APP_USER" DATABASE_URL="$DATABASE_URL" npm run migrate
trap - ERR

echo "▶ 새 버전으로 교체하고 재시작"
switch_to "$NEW"

if health; then
  echo "✔ 업데이트 완료: $RELEASE"
  ls -1dt "$APP_DIR"/releases/* | tail -n +$((KEEP + 1)) | xargs -r rm -rf
  exit 0
fi

echo "✖ 새 버전이 응답하지 않아 이전 버전으로 되돌립니다." >&2
if [ -n "$PREV" ] && [ -d "$PREV" ]; then
  switch_to "$PREV"
  health && echo "  이전 버전으로 되돌렸어요." >&2
fi
echo "  원인 확인: journalctl -u $SERVICE -n 100" >&2
exit 1
