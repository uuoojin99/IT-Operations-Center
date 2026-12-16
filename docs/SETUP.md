# 사내 서버 준비와 배포

Ubuntu LTS 서버 한 대 기준입니다. 명령은 관리자 권한(sudo)으로 실행합니다.

## 1. 프로그램 설치

```bash
# Node.js 22 LTS
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash -
sudo apt-get install -y nodejs postgresql nginx rsync
```

## 2. 서비스 계정과 폴더

```bash
sudo useradd --system --create-home --shell /bin/bash itops
sudo mkdir -p /opt/it-operations-center/releases /var/lib/it-operations-center/uploads /var/backups/it-operations-center
sudo chown -R itops:itops /opt/it-operations-center /var/lib/it-operations-center /var/backups/it-operations-center
```

## 3. 데이터베이스

```bash
sudo -u postgres psql -c "CREATE USER itops PASSWORD '긴-비밀번호'"
sudo -u postgres psql -c "CREATE DATABASE itops OWNER itops"
```

## 4. 설정 파일

`/etc/it-operations-center.env` (권한 600, 소유자 itops):

```bash
DATABASE_URL=postgres://itops:긴-비밀번호@127.0.0.1:5432/itops
UPLOAD_DIR=/var/lib/it-operations-center/uploads
PORT=3000
COOKIE_SECURE=false
```

```bash
sudo chown itops:itops /etc/it-operations-center.env && sudo chmod 600 /etc/it-operations-center.env
```

## 5. systemd와 Nginx

저장소의 `deploy/` 폴더에 있는 파일을 복사합니다.

```bash
sudo cp deploy/systemd/it-operations-center.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable it-operations-center

sudo cp deploy/nginx/it-operations-center.conf /etc/nginx/sites-available/
sudo ln -s /etc/nginx/sites-available/it-operations-center /etc/nginx/sites-enabled/
# server_name과 허용할 사내 IP 대역을 회사에 맞게 고친 뒤
sudo nginx -t && sudo systemctl reload nginx
```

Nginx가 `X-Real-IP`에 실제 PC IP를 넣어 주므로, 앱은 요청마다 그 IP를 기록합니다. 앱 포트(3000)는 외부에 열지 마세요.

러너(itops 계정)가 배포 후 서비스를 다시 시작할 수 있게 허용합니다:

```bash
echo 'itops ALL=(root) NOPASSWD: /usr/bin/systemctl restart it-operations-center' | sudo tee /etc/sudoers.d/it-operations-center
sudo chmod 440 /etc/sudoers.d/it-operations-center
```

## 6. GitHub Actions 셀프 호스티드 러너

사내 서버가 GitHub에 먼저 연결하는 방식이라 방화벽에 들어오는 포트를 열 필요가 없습니다. 서버에서 `github.com`으로 나가는 HTTPS만 허용하면 됩니다.

1. GitHub 저장소 → Settings → Actions → Runners → **New self-hosted runner** → Linux를 고릅니다.
2. 화면에 나오는 명령을 **itops 계정으로** 실행합니다 (`sudo -iu itops`).
3. `./config.sh` 단계에서 라벨을 물으면 `it-ops`를 입력합니다.
4. 서비스로 등록합니다: `sudo ./svc.sh install itops && sudo ./svc.sh start`

이제 main 브랜치에 코드가 올라가면:

1. GitHub에서 타입 검사·테스트·빌드를 합니다.
2. 통과하면 서버의 러너가 `deploy/deploy.sh`를 실행합니다: 새 폴더에 설치·빌드 → DB 변경 적용 → 현재 버전 교체 → 재시작 → `/api/health` 확인.
3. DB 변경까지 실패하면 돌고 있던 버전을 그대로 두고, 새 버전이 응답하지 않으면 이전 버전으로 되돌립니다.

## 7. 첫 관리자 계정

첫 배포가 끝난 뒤 한 번만 실행합니다.

```bash
sudo -iu itops
cd /opt/it-operations-center/current
set -a; source /etc/it-operations-center.env; set +a
npm run create-admin -- 아이디 이름
```

이후 담당자 계정은 `/staff/admin` 화면에서 추가합니다.

## 8. 백업

```bash
sudo -iu itops crontab -e
# 매일 새벽 2시 30분, 30일치 보관
30 2 * * * /opt/it-operations-center/current/deploy/backup.sh >> /var/backups/it-operations-center/backup.log 2>&1
```

복구: `pg_restore --clean --dbname "$DATABASE_URL" db-날짜.dump`, 첨부는 `uploads-날짜.tar.gz`를 `/var/lib/it-operations-center`에 풉니다.

## 9. 직원 PC 바로가기

사내 DNS에 주소(예: `it.회사도메인`)를 등록하고, 직원 PC 바탕화면에 `http://it.회사도메인/` 바로가기를 배포합니다.
