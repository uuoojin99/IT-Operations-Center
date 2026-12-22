# 사내 서버 설치와 업데이트

Ubuntu LTS 서버 한 대 기준입니다. 서버는 **설치하거나 업데이트할 때만** GitHub에 연결합니다. 평소에는 GitHub와 연결이 없고, 들어오는 포트를 열 필요도 없습니다.

| 할 일 | 명령 | 언제 |
| --- | --- | --- |
| 설치 | `sudo /opt/it-operations-center/repo/deploy/install.sh` | 처음 한 번 |
| 업데이트 | `sudo /opt/it-operations-center/repo/deploy/update.sh` | 새 버전을 올리고 싶을 때 |
| 되돌리기 | `sudo /opt/it-operations-center/repo/deploy/update.sh --rollback` | 업데이트 후 문제가 있을 때 |
| https 켜기 | `sudo /opt/it-operations-center/repo/deploy/enable-https.sh` | 설치 때 켜지 않았거나 주소를 바꿀 때 ([HTTPS.md](HTTPS.md)) |

## 0. 서버 준비

- Ubuntu LTS, CPU 2코어, 메모리 4GB, 디스크 100GB 이상
- 서버에서 `github.com`, `registry.npmjs.org`, `deb.nodesource.com`, Ubuntu 패키지 저장소로 나가는 HTTPS 허용 (설치·업데이트할 때만 씀)

## 1. 코드 받기 (처음 한 번)

저장소가 공개라 별도 키 없이 받을 수 있습니다.

```bash
sudo apt-get update && sudo apt-get install -y git
sudo useradd --system --create-home --shell /bin/bash itops
sudo mkdir -p /opt/it-operations-center && sudo chown itops:itops /opt/it-operations-center
sudo -u itops git clone https://github.com/uuoojin99/IT-Operations-Center.git /opt/it-operations-center/repo
```

비밀번호, DB 접속 정보 같은 운영 값은 저장소에 넣지 않고 서버의 `/etc/it-operations-center.env`에만 둡니다(설치 스크립트가 만듭니다). 직원 요청과 첨부도 서버 DB와 폴더에만 저장되고 GitHub에는 올라가지 않습니다.

## 2. 설치

```bash
sudo /opt/it-operations-center/repo/deploy/install.sh
```

스크립트가 차례로 해 줍니다:

1. Node.js 22, PostgreSQL, Nginx 설치
2. 첨부·백업 폴더 만들기
3. DB와 설정 파일 `/etc/it-operations-center.env` 만들기 (DB 비밀번호는 무작위로 정해 이 파일에만 저장)
4. systemd 서비스 등록 (서버를 다시 켜도 자동 시작)
5. Nginx 설정: 사내 주소를 물어봅니다(모르면 엔터). 사내 IP 대역(10.x, 172.16~31.x, 192.168.x)만 접속 허용
6. 매일 새벽 2시 30분 백업 예약 (DB + 첨부, 30일 보관)
7. 첫 빌드와 실행
8. 첫 관리자 계정 만들기 (아이디, 이름, 비밀번호 입력)
9. https 켜기: "https를 켤까요?"에서 엔터면 서버 주소를 찾아 인증서를 만들고 https로 바꿉니다. 직원 PC는 `http://서버주소/ca/`에서 인증서를 한 번 설치합니다. ([HTTPS.md](HTTPS.md))

끝나면 직원 화면(`https://서버주소/`)과 담당자 화면(`https://서버주소/staff`) 주소를 알려 줍니다(https를 건너뛰면 `http://`). 다시 실행해도 이미 된 단계는 건너뜁니다.

허용할 IP 대역을 바꾸려면 `/etc/nginx/sites-available/it-operations-center`의 `allow` 줄을 고치고 `sudo nginx -t && sudo systemctl reload nginx`를 실행합니다.

## 3. 업데이트

새 버전이 GitHub main에 합쳐진 뒤, 원하는 때에 서버에서:

```bash
sudo /opt/it-operations-center/repo/deploy/update.sh
```

1. GitHub에서 최신 코드를 받습니다. (이미 최신이면 아무것도 하지 않습니다)
2. 새 폴더에 설치·빌드합니다. 지금 돌고 있는 버전은 건드리지 않습니다.
3. DB 변경을 적용합니다.
4. 새 버전으로 바꾸고 재시작한 뒤 응답을 확인합니다.

- 2~3단계에서 실패하면 멈추고, **지금 버전이 그대로 계속 돌아갑니다.**
- 4단계에서 새 버전이 응답하지 않으면 **자동으로 이전 버전으로 되돌립니다.**
- 특정 버전으로 올리려면 태그나 커밋을 붙입니다: `update.sh v1.0.0`
- 최근 5개 버전을 `/opt/it-operations-center/releases`에 보관합니다.

업데이트 중 재시작하는 몇 초 동안은 화면이 응답하지 않을 수 있으니, 요청이 적은 시간에 하는 것을 권합니다.

### 되돌리기

```bash
sudo /opt/it-operations-center/repo/deploy/update.sh --rollback
```

바로 전 버전으로 돌아갑니다. DB 변경은 되돌리지 않으므로, DB 구조가 바뀐 업데이트였다면 백업으로 복구해야 할 수 있습니다.

## 4. 백업과 복구

백업 파일: `/var/backups/it-operations-center/` (`db-날짜.dump`, `uploads-날짜.tar.gz`)

```bash
# 복구 예시
sudo systemctl stop it-operations-center
sudo -iu itops bash -c 'set -a; source /etc/it-operations-center.env; pg_restore --clean --if-exists --dbname "$DATABASE_URL" /var/backups/it-operations-center/db-날짜.dump'
sudo tar -xzf /var/backups/it-operations-center/uploads-날짜.tar.gz -C /var/lib/it-operations-center
sudo systemctl start it-operations-center
```

## 5. 상태 확인

```bash
sudo systemctl status it-operations-center     # 실행 중인지
sudo journalctl -u it-operations-center -n 100 # 최근 로그
curl http://127.0.0.1:3000/api/health          # {"ok":true} 이면 정상
```

## 6. 직원 PC 바로가기

사내 DNS에 주소(예: `it.회사도메인`)를 등록하고, 직원 PC 바탕화면에 `http://it.회사도메인/` 바로가기를 배포합니다.

## 7. https 적용 (선택)

윈도우 알림 팝업을 쓰려면 https로 접속해야 합니다. 설치 때 https를 켜지 않았다면 나중에 이 한 줄로 켭니다. 사내 인증기관이 없어도 됩니다.

```bash
sudo /opt/it-operations-center/repo/deploy/enable-https.sh   # 서버 주소를 찾아 물어봄
```

직원 PC에 루트 인증서를 배포하는 방법(GPO)과 방화벽, 갱신은 [HTTPS.md](HTTPS.md)를 보세요.
