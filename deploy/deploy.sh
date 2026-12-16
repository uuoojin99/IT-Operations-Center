#!/usr/bin/env bash
# GitHub Actions 셀프 호스티드 러너가 main에 올라온 새 버전을 배포할 때 실행합니다.
# 1) 새 폴더에 코드 복사 → 2) 설치·빌드 → 3) DB 변경 적용 → 4) 현재 버전 교체 → 5) 재시작·확인
# 3)까지 실패하면 지금 돌고 있는 버전은 그대로 둡니다. 5)에서 실패하면 이전 버전으로 되돌립니다.
set -euo pipefail

APP_DIR=/opt/it-operations-center
ENV_FILE=/etc/it-operations-center.env
SERVICE=it-operations-center
KEEP=5
RELEASE="$(date +%Y%m%d%H%M%S)-${GITHUB_SHA:-manual}"
NEW="$APP_DIR/releases/$RELEASE"
SRC="${GITHUB_WORKSPACE:-$(cd "$(dirname "$0")/.." && pwd)}"

echo "▶ 새 버전 준비: $RELEASE"
mkdir -p "$NEW"
rsync -a --delete --exclude .git --exclude node_modules --exclude .next "$SRC/" "$NEW/"

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

cd "$NEW"
npm ci --no-audit --no-fund
npm run build

echo "▶ DB 변경 적용"
npm run migrate

PREV="$(readlink -f "$APP_DIR/current" || true)"
ln -sfn "$NEW" "$APP_DIR/current.tmp"
mv -Tf "$APP_DIR/current.tmp" "$APP_DIR/current"

echo "▶ 서비스 재시작"
sudo /usr/bin/systemctl restart "$SERVICE"

for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${PORT:-3000}/api/health" >/dev/null; then
    echo "✔ 배포 완료: $RELEASE"
    # 오래된 버전 정리 (최근 $KEEP개 보관)
    ls -1dt "$APP_DIR"/releases/* | tail -n +$((KEEP + 1)) | xargs -r rm -rf
    exit 0
  fi
  sleep 2
done

echo "✖ 새 버전이 응답하지 않아 이전 버전으로 되돌립니다."
if [ -n "$PREV" ] && [ -d "$PREV" ]; then
  ln -sfn "$PREV" "$APP_DIR/current.tmp"
  mv -Tf "$APP_DIR/current.tmp" "$APP_DIR/current"
  sudo /usr/bin/systemctl restart "$SERVICE"
fi
exit 1
