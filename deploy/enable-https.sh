#!/usr/bin/env bash
# 사내 서버를 https로 바꿉니다. 사내 인증기관이 없을 때 쓰는 방법이에요.
#
#   sudo /opt/it-operations-center/repo/deploy/enable-https.sh                              # 주소를 자동으로 찾아 물어봄
#   sudo /opt/it-operations-center/repo/deploy/enable-https.sh 192.168.0.10 it.company.local # 주소를 직접 지정
#   sudo .../enable-https.sh --yes                                                          # 묻지 않고 자동으로 찾은 주소로
#
# 주소: 직원들이 접속할 서버 주소(IP, 호스트명, 여러 개 가능). 인증서에 적힌 주소로 접속해야 경고가 안 뜹니다.
#       주소를 안 주면 서버의 IP와 호스트명을 찾아서 보여 주고, 엔터로 그대로 쓰거나 고칠 수 있어요.
#
# 하는 일: 사내 루트 인증서(처음 한 번) → 서버 인증서 → 직원용 인증서 설치 페이지(http://서버주소/ca/)
#          → Nginx를 443(https)로, 80은 https로 넘기기 → 로그인 쿠키를 https 전용으로 → 방화벽(ufw) 443 열기
#
# 다시 실행해도 됩니다. 루트 인증서는 그대로 두고 서버 인증서만 새로 만들어요.
# 주소를 추가하거나 서버 인증서가 만료되기 전(약 2년)에 다시 실행하면 직원 PC는 손댈 필요가 없어요.
# 직원 PC에 루트 인증서를 배포하는 방법은 docs/HTTPS.md 를 보세요.
set -Eeuo pipefail

ENV_FILE=/etc/it-operations-center.env
SERVICE=it-operations-center
TLS_DIR=/etc/it-operations-center/tls
CA_PUBLIC_DIR=/var/www/it-operations-center-ca   # 직원이 받아 가는 공개 파일(루트 인증서, 설치 파일)
NGINX_CONF="/etc/nginx/sites-available/$SERVICE"
TEMPLATE="$(cd "$(dirname "$0")" && pwd)/nginx/$SERVICE-https.conf"
CA_NAME="IT Operations Center Root CA"
CA_DAYS=3650     # 루트 인증서 10년
SERVER_DAYS=825  # 서버 인증서 약 2년 3개월 (브라우저가 받아 주는 최대에 가깝게)

usage() {
  echo "사용법: sudo $0 [--yes] [서버 주소 ...]" >&2
  echo "  예:   sudo $0                                  # 주소 자동으로 찾기" >&2
  echo "        sudo $0 192.168.0.10 it.company.local    # 직접 지정" >&2
  exit 1
}

# 서버 IP(루프백·도커 브리지 제외)와 호스트명을 찾습니다.
detect_addrs() {
  local ip h f
  for ip in $(hostname -I 2>/dev/null); do
    [[ "$ip" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || continue   # IPv6 제외
    [[ "$ip" =~ ^127\. || "$ip" =~ ^172\.17\. ]] && continue
    echo "$ip"
  done
  h="$(hostname -s 2>/dev/null || true)"
  f="$(hostname -f 2>/dev/null || true)"
  [ -n "$h" ] && [ "$h" != localhost ] && echo "$h"
  [[ "$f" == *.* && "$f" != localhost* && "$f" != "$h" ]] && echo "$f"
  # 설치할 때 적은 사내 주소(Nginx server_name)도 넣습니다.
  if [ -f "$NGINX_CONF" ]; then
    grep -E '^[[:space:]]*server_name[[:space:]]' "$NGINX_CONF" | sed -E 's/^[[:space:]]*server_name[[:space:]]+//; s/;.*//' \
      | tr ' ' '\n' | grep -vE '^(_|)$' || true
  fi
  return 0
}

if [ "$(id -u)" -ne 0 ]; then
  echo "관리자 권한으로 실행해 주세요: sudo $0 $*" >&2
  exit 1
fi
ASSUME_YES=false
ARGS=()
for a in "$@"; do
  case "$a" in
    -y|--yes) ASSUME_YES=true ;;
    -h|--help) usage ;;
    *) ARGS+=("$a") ;;
  esac
done
if [ "${#ARGS[@]}" -eq 0 ]; then
  mapfile -t ARGS < <(detect_addrs | awk '!seen[$0]++')
  if [ "$ASSUME_YES" = false ] && [ -t 0 ]; then
    echo "직원들이 접속할 서버 주소로 인증서를 만들어요. 찾은 주소: ${ARGS[*]:-(없음)}"
    echo "  사내 DNS 이름(예: it.company.local)이 있으면 함께 적어 주세요. 여기 없는 주소로 접속하면 경고가 떠요."
    read -r -p "  엔터=그대로, 바꾸려면 쓸 주소를 모두 공백으로 띄워 입력: " line || true
    [ -n "${line:-}" ] && read -r -a ARGS <<< "$line"
  fi
fi
[ "${#ARGS[@]}" -ge 1 ] || { echo "서버 주소를 찾지 못했어요. 주소를 직접 적어 주세요." >&2; usage; }
set -- "${ARGS[@]}"
[ -f "$TEMPLATE" ] || { echo "Nginx 설정 틀이 없어요: $TEMPLATE" >&2; exit 1; }

step() { echo; echo "▶ $*"; }

# 주소를 IP와 호스트명으로 나눕니다.
SAN=()
NAMES=()
for addr in "$@"; do
  if [[ "$addr" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then
    SAN+=("IP:$addr")
  elif [[ "$addr" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ ]]; then
    SAN+=("DNS:$addr")
  else
    echo "주소 형식이 이상해요: $addr (IP 예: 192.168.0.10, 호스트명 예: it.company.local)" >&2
    exit 1
  fi
  NAMES+=("$addr")
done
SAN_LIST="$(IFS=,; echo "${SAN[*]}")"

step "1/6 사내 루트 인증서"
install -d -m 700 "$TLS_DIR"
if [ -f "$TLS_DIR/ca.key" ] && [ -f "$TLS_DIR/ca.crt" ]; then
  echo "  이미 있어 그대로 씁니다. (만료: $(openssl x509 -in "$TLS_DIR/ca.crt" -noout -enddate | cut -d= -f2))"
else
  openssl req -x509 -new -sha256 -days "$CA_DAYS" -nodes \
    -newkey rsa:4096 -keyout "$TLS_DIR/ca.key" -out "$TLS_DIR/ca.crt" \
    -subj "/CN=$CA_NAME" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
    -addext "keyUsage=critical,keyCertSign,cRLSign" \
    -addext "subjectKeyIdentifier=hash" 2>/dev/null
  chmod 600 "$TLS_DIR/ca.key"
  echo "  새로 만들었어요. 이 루트 인증서를 직원 PC에 배포해야 경고가 안 떠요. (docs/HTTPS.md)"
fi
# 윈도우에서 더블클릭·GPO로 가져오기 쉬운 이름으로도 둡니다(내용은 같음, 공개해도 되는 파일).
install -m 644 "$TLS_DIR/ca.crt" "$TLS_DIR/itops-root-ca.cer"

step "2/6 서버 인증서 ($*)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
cat > "$WORK/ext.cnf" <<EOF
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=$SAN_LIST
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid
EOF
openssl req -new -sha256 -nodes -newkey rsa:2048 \
  -keyout "$WORK/server.key" -out "$WORK/server.csr" -subj "/CN=$1" 2>/dev/null
openssl x509 -req -sha256 -days "$SERVER_DAYS" -in "$WORK/server.csr" \
  -CA "$TLS_DIR/ca.crt" -CAkey "$TLS_DIR/ca.key" -CAcreateserial -CAserial "$TLS_DIR/ca.srl" \
  -extfile "$WORK/ext.cnf" -out "$WORK/server.crt" 2>/dev/null
openssl verify -CAfile "$TLS_DIR/ca.crt" "$WORK/server.crt" >/dev/null
# 이전 인증서는 하나만 남겨 둡니다(문제 생기면 되돌리기용).
for f in server.crt server.key; do
  [ -f "$TLS_DIR/$f" ] && cp -p "$TLS_DIR/$f" "$TLS_DIR/$f.prev"
done
install -m 644 "$WORK/server.crt" "$TLS_DIR/server.crt"
install -m 600 "$WORK/server.key" "$TLS_DIR/server.key"
echo "  주소: $SAN_LIST"
echo "  만료: $(openssl x509 -in "$TLS_DIR/server.crt" -noout -enddate | cut -d= -f2)"

step "3/6 직원용 인증서 설치 페이지"
FP="$(openssl x509 -in "$TLS_DIR/ca.crt" -noout -fingerprint -sha256 | cut -d= -f2)"
install -d -m 755 "$CA_PUBLIC_DIR"
install -m 644 "$TLS_DIR/ca.crt" "$CA_PUBLIC_DIR/itops-root-ca.cer"
# 더블클릭하면 관리자 권한을 요청한 뒤 루트 인증서를 윈도우 "신뢰할 수 있는 루트 인증 기관"에 넣습니다.
# 인증서 내용을 파일 안에 넣어 두어 이 파일 하나만 받으면 됩니다. (윈도우 줄바꿈 CRLF, 영문 안내)
{
  echo '@echo off'
  echo 'setlocal'
  echo 'rem IT Operations Center root certificate installer'
  echo 'net session >nul 2>&1'
  echo 'if errorlevel 1 ('
  echo '  echo Requesting administrator permission...'
  echo '  powershell -NoProfile -Command "Start-Process -FilePath '"'"'%~f0'"'"' -Verb RunAs"'
  echo '  exit /b'
  echo ')'
  echo 'set "CER=%TEMP%\itops-root-ca.cer"'
  echo 'del "%CER%" >nul 2>&1'
  while IFS= read -r l; do echo ">>\"%CER%\" echo $l"; done < "$TLS_DIR/ca.crt"
  echo 'certutil -addstore -f Root "%CER%"'
  echo 'if errorlevel 1 ('
  echo '  echo.'
  echo '  echo FAILED. Please contact the IT team.'
  echo ') else ('
  echo '  echo.'
  echo '  echo DONE. Close all browser windows and open them again.'
  echo ')'
  echo 'del "%CER%" >nul 2>&1'
  echo 'pause'
} | sed 's/$/\r/' > "$CA_PUBLIC_DIR/install-root-ca.cmd"
chmod 644 "$CA_PUBLIC_DIR/install-root-ca.cmd"
cat > "$CA_PUBLIC_DIR/index.html" <<HTML
<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>IT 요청 서비스 인증서 설치</title>
<style>body{font-family:"Malgun Gothic",system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 20px;line-height:1.6;color:#222}
a.btn{display:inline-block;background:#2563eb;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600}
code{background:#f3f4f6;padding:2px 6px;border-radius:4px;word-break:break-all}li{margin:8px 0}.muted{color:#666;font-size:14px}</style></head>
<body>
<h1>IT 요청 서비스 인증서 설치</h1>
<p>사내 IT 요청 서비스는 https로 접속합니다. 이 PC에 회사 인증서를 한 번 설치하면 브라우저 경고 없이 열립니다.</p>
<ol>
<li><a class="btn" href="install-root-ca.cmd" download>설치 파일 받기</a></li>
<li>받은 <b>install-root-ca.cmd</b>를 실행합니다. "Windows의 PC 보호" 창이 뜨면 <b>추가 정보 → 실행</b>을 누릅니다.</li>
<li>"이 앱이 디바이스를 변경하도록 허용하시겠어요?"에서 <b>예</b>를 누릅니다. (PC 관리자 권한이 필요합니다)</li>
<li>DONE이 보이면 브라우저를 모두 닫았다가 다시 열고 <a href="/">IT 요청 서비스</a>로 들어갑니다.</li>
</ol>
<p class="muted">직접 설치하려면 <a href="itops-root-ca.cer" download>인증서 파일(itops-root-ca.cer)</a>을 받아 더블클릭 → 인증서 설치 → 로컬 컴퓨터 → "신뢰할 수 있는 루트 인증 기관"에 넣습니다.<br>
인증서 지문(SHA-256): <code>$FP</code></p>
</body></html>
HTML
chmod 644 "$CA_PUBLIC_DIR/index.html"
echo "  직원이 http://서버주소/ca/ 에서 설치 파일을 받을 수 있어요. (https로 바꾼 뒤에도 이 주소는 http로 열려요)"
echo "  지문(SHA-256): $FP"

step "4/6 Nginx를 https로"
# 지금 설정에서 고쳐 둔 allow/deny 줄을 그대로 옮깁니다. 없으면 기본 사내 대역.
ALLOW_RULES=""
if [ -f "$NGINX_CONF" ]; then
  ALLOW_RULES="$(grep -E '^[[:space:]]*(allow|deny)[[:space:]]' "$NGINX_CONF" | awk '!seen[$0]++' || true)"
fi
if [ -z "$ALLOW_RULES" ]; then
  ALLOW_RULES="$(printf '    allow 10.0.0.0/8;\n    allow 172.16.0.0/12;\n    allow 192.168.0.0/16;\n    allow 127.0.0.1;\n    deny all;')"
fi
[ -f "$NGINX_CONF" ] && cp -p "$NGINX_CONF" "$WORK/nginx.prev"
SERVER_NAMES="${NAMES[*]}"
NAMES_TXT="$SERVER_NAMES" RULES_TXT="$ALLOW_RULES" awk '
  { gsub(/__SERVER_NAMES__/, ENVIRON["NAMES_TXT"]) }
  /^__ALLOW_RULES__$/ { print ENVIRON["RULES_TXT"]; next }
  { print }
' "$TEMPLATE" > "$NGINX_CONF"
ln -sfn "$NGINX_CONF" "/etc/nginx/sites-enabled/$SERVICE"
if ! nginx -t -q; then
  echo "✖ Nginx 설정 검사에 실패해 이전 설정으로 되돌렸어요." >&2
  if [ -f "$WORK/nginx.prev" ]; then cp -p "$WORK/nginx.prev" "$NGINX_CONF"; else rm -f "$NGINX_CONF" "/etc/nginx/sites-enabled/$SERVICE"; fi
  exit 1
fi
systemctl reload nginx
echo "  $NGINX_CONF (80 → https, 443에서 앱으로 연결)"

step "5/6 로그인 쿠키를 https 전용으로"
if [ -f "$ENV_FILE" ]; then
  if grep -q '^COOKIE_SECURE=' "$ENV_FILE"; then
    sed -i 's/^COOKIE_SECURE=.*/COOKIE_SECURE=true/' "$ENV_FILE"
  else
    echo 'COOKIE_SECURE=true' >> "$ENV_FILE"
  fi
  systemctl restart "$SERVICE"
  echo "  $ENV_FILE 의 COOKIE_SECURE=true, 앱 재시작 (담당자는 한 번 다시 로그인해야 해요)"
else
  echo "  $ENV_FILE 이 없어 건너뜁니다. 설치(deploy/install.sh)를 먼저 하세요."
fi

step "6/6 방화벽"
if command -v ufw >/dev/null && ufw status | grep -q '^Status: active'; then
  ufw allow 443/tcp >/dev/null
  ufw allow 80/tcp >/dev/null
  echo "  ufw에서 443(https)과 80(https로 넘기기용)을 열었어요."
else
  echo "  서버 방화벽(ufw)이 꺼져 있어 따로 열 것은 없어요."
fi
echo "  서버 앞에 사내 방화벽이 있으면 직원 PC → 이 서버 443/TCP 를 허용해 달라고 요청하세요."

echo
echo "✔ https 적용 완료"
for n in "${NAMES[@]}"; do
  echo "  직원 화면:   https://$n/      담당자 화면: https://$n/staff"
done
echo
echo "  직원 PC 인증서 설치: 직원이 http://${NAMES[0]}/ca/ 를 열어 설치 파일 실행"
echo "                       또는 GPO로 한 번에 배포 ($TLS_DIR/itops-root-ca.cer, docs/HTTPS.md)"
echo "  루트 인증서 개인키 $TLS_DIR/ca.key 는 서버 밖으로 꺼내지 말고, 백업만 안전한 곳에 따로 두세요."
