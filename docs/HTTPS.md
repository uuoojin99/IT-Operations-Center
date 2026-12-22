# 사내 서버에 https 적용하기

사내 인증기관(AD 인증서 서비스 등)이 없을 때 쓰는 방법입니다. 서버에서 **사내 루트 인증서**를 직접 만들고, 그 루트 인증서로 서버 인증서에 서명합니다. 직원 PC가 이 루트 인증서를 믿도록 한 번 배포해 두면 브라우저 경고 없이 `https://서버주소`로 접속됩니다.

https로 바꾸면 좋아지는 것:

- 윈도우 알림(화면 오른쪽 아래 팝업)을 켤 수 있습니다. 브라우저는 http 주소에서는 알림을 막습니다.
- 담당자 로그인과 요청 내용이 사내망에서도 암호화되어 오갑니다.

## 가장 쉬운 방법

1. **서버**: 설치(`deploy/install.sh`) 마지막에 "https를 켤까요?"에서 엔터. 서버 IP와 호스트명을 찾아서 보여 주니, 사내 DNS 이름이 있으면 함께 적고 엔터를 누릅니다.
   이미 설치한 서버라면 `sudo /opt/it-operations-center/repo/deploy/enable-https.sh` 한 줄이면 됩니다(주소는 똑같이 자동으로 찾아 물어봄).
2. **직원 PC**: 브라우저로 `http://서버주소/ca/`를 열고 **설치 파일 받기** → 받은 파일 실행 → "예". 브라우저를 다시 열면 끝입니다.
   PC가 많으면 이 단계 대신 GPO로 한 번에 배포하세요(아래 3장).

`http://서버주소/ca/`는 https로 바꾼 뒤에도 http로 열리므로, 인증서를 아직 설치하지 않은 PC도 들어갈 수 있습니다. 나머지 http 주소는 모두 https로 넘어갑니다.

| 순서 | 할 일 | 어디서 |
| --- | --- | --- |
| 1 | `enable-https.sh` 실행 (설치 때 자동, 인증서 만들기, Nginx 443, 80→https) | 서버 |
| 2 | 방화벽 443/TCP 허용 확인 | 서버·사내 방화벽 |
| 3 | 루트 인증서를 직원 PC에 설치 (`/ca/` 페이지 또는 GPO) | 직원 PC·도메인 컨트롤러 |
| 4 | 접속 주소를 `https://`로 안내, 바로가기 교체 | 직원 PC |

> 직원 PC에 루트 인증서가 들어가기 전에 https로 접속하면 "연결이 비공개로 설정되어 있지 않습니다" 경고가 뜹니다. 경고를 아예 안 보이게 하려면 GPO로 루트 인증서를 먼저 배포하고(아래 "미리 루트 인증서만 만들기"와 3장) 그다음 1단계를 실행하세요.

## 1. 서버에서 https 켜기

```bash
sudo /opt/it-operations-center/repo/deploy/enable-https.sh                               # 주소 자동으로 찾아 물어봄
sudo /opt/it-operations-center/repo/deploy/enable-https.sh 192.168.0.10 it.company.local  # 주소 직접 지정
```

주소를 주지 않으면 서버의 IP(루프백·도커 제외), 호스트명, 설치 때 적은 사내 주소를 찾아 보여 줍니다. 엔터를 누르면 그대로 쓰고, 다르게 하려면 쓸 주소를 모두 공백으로 띄워 입력합니다. `--yes`를 붙이면 묻지 않습니다.

설치할 때 묻지 않게 하려면:

```bash
sudo ITOPS_HTTPS=yes ITOPS_ADDRS="192.168.0.10 it.company.local" /opt/it-operations-center/repo/deploy/install.sh
```

(`ITOPS_HTTPS=no`면 https를 건너뜁니다. `ITOPS_ADDRS`를 빼면 자동으로 찾은 주소를 씁니다.)

스크립트가 하는 일:

1. 사내 루트 인증서 만들기 (`/etc/it-operations-center/tls/ca.crt`, 10년). 이미 있으면 그대로 씁니다.
2. 서버 인증서 만들기 (`server.crt`, 약 2년 3개월). 주소가 인증서에 들어갑니다.
3. 직원용 인증서 설치 페이지 만들기 (`http://서버주소/ca/`): 설치 파일 `install-root-ca.cmd`, 인증서 파일, 지문(SHA-256)
4. Nginx 설정을 https용으로 바꾸기: 443에서 https를 받아 앱(3000)으로 넘기고, 80으로 들어오면 같은 주소의 https로 보냅니다(`/ca/`만 예외). 지금 설정에서 고쳐 둔 사내 IP 대역(`allow` 줄)은 그대로 옮깁니다. 설정 검사에 실패하면 이전 설정으로 되돌립니다.
5. `/etc/it-operations-center.env`의 `COOKIE_SECURE=true`로 바꾸고 앱 재시작 (담당자는 한 번 다시 로그인)
6. 서버 방화벽(ufw)이 켜져 있으면 443과 80 열기

**인증서에 적은 주소로만 경고 없이 접속됩니다.** 예를 들어 `192.168.0.10`과 `it.company.local`로 만들었다면 `https://192.168.0.10/`과 `https://it.company.local/`은 되지만, 서버의 다른 IP나 별칭으로는 경고가 뜹니다. 주소를 추가하려면 모든 주소를 적어 다시 실행합니다. 루트 인증서는 바뀌지 않으므로 직원 PC는 다시 손댈 필요가 없습니다.

### 미리 루트 인증서만 만들기

직원 PC 배포를 먼저 끝내고 싶다면, https 전환 전에 루트 인증서만 만들어 둘 수 있습니다. 나중에 `enable-https.sh`가 이 루트 인증서를 그대로 씁니다.

```bash
sudo install -d -m 700 /etc/it-operations-center/tls
cd /etc/it-operations-center/tls
sudo openssl req -x509 -new -sha256 -days 3650 -nodes -newkey rsa:4096 \
  -keyout ca.key -out ca.crt -subj "/CN=IT Operations Center Root CA" \
  -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
  -addext "keyUsage=critical,keyCertSign,cRLSign" -addext "subjectKeyIdentifier=hash"
sudo chmod 600 ca.key && sudo cp ca.crt itops-root-ca.cer
```

### 인증서 파일을 내 PC로 가져오기

`itops-root-ca.cer`는 공개 인증서라 메일이나 공유 폴더로 옮겨도 됩니다. 윈도우 PC에서:

```powershell
scp 서버계정@192.168.0.10:/etc/it-operations-center/tls/itops-root-ca.cer .
```

**`ca.key`(루트 인증서 개인키)는 절대 서버 밖으로 꺼내거나 공유하지 마세요.** 이 키가 있으면 직원 PC가 믿는 가짜 인증서를 아무 사이트용으로나 만들 수 있습니다. 서버를 다시 만들 때를 대비해 USB 같은 오프라인 저장소에만 따로 백업해 두세요. (매일 백업 `backup.sh`에는 들어가지 않습니다.) 키를 잃어버리면 루트 인증서를 새로 만들어 직원 PC에 다시 배포해야 합니다.

## 2. 방화벽

- **서버(ufw)**: 켜져 있으면 스크립트가 443/TCP와 80/TCP를 엽니다. 직접 확인하려면 `sudo ufw status`.
- **사내 방화벽·스위치 ACL**: 직원 PC 대역 → 서버 IP의 **443/TCP**를 허용해야 합니다. 80/TCP는 예전 http 주소로 들어온 사람을 https로 넘기는 용도라 열어 두는 것을 권합니다.
- 서버에서 바깥(인터넷)으로 443을 열 필요는 없습니다.

## 3. 직원 PC에 루트 인증서 설치

Chrome과 Edge는 윈도우 인증서 저장소를 그대로 쓰므로, 윈도우의 **신뢰할 수 있는 루트 인증 기관**에 넣으면 됩니다.

### 직원이 직접: `http://서버주소/ca/`

1. 브라우저로 `http://서버주소/ca/`를 엽니다.
2. **설치 파일 받기**로 `install-root-ca.cmd`를 받아 실행합니다. SmartScreen("Windows의 PC 보호")이 뜨면 **추가 정보 → 실행**.
3. 관리자 권한 확인 창에서 **예**. `DONE`이 보이면 브라우저를 모두 닫았다가 다시 엽니다.

PC 관리자 권한이 필요합니다. 직원에게 관리자 권한이 없으면 IT 담당자가 원격으로 실행하거나 GPO를 쓰세요. 페이지에 적힌 지문(SHA-256)이 서버에서 `enable-https.sh`가 보여 준 지문과 같은지 확인하면, 중간에 파일이 바뀌지 않았는지 알 수 있습니다.

### 도메인(Active Directory)에 가입된 PC: 그룹 정책으로 한 번에

도메인 컨트롤러(또는 그룹 정책 관리 도구가 있는 PC)에서:

1. **그룹 정책 관리**(`gpmc.msc`)를 엽니다.
2. 직원 PC가 들어 있는 OU(또는 도메인)에서 오른쪽 클릭 → **이 도메인에서 GPO를 만들어 여기에 연결** → 이름 예: `IT 요청 서비스 루트 인증서`.
3. 만든 GPO를 오른쪽 클릭 → **편집**.
4. **컴퓨터 구성 → 정책 → Windows 설정 → 보안 설정 → 공개 키 정책 → 신뢰할 수 있는 루트 인증 기관**
5. 오른쪽 클릭 → **가져오기** → `itops-root-ca.cer` 선택 → 저장소는 그대로 "신뢰할 수 있는 루트 인증 기관" → 마침.
6. 직원 PC는 다음 재부팅이나 정책 새로 고침(약 90분) 때 적용됩니다. 바로 확인하려면 직원 PC에서 `gpupdate /force`.

**확인**: 직원 PC에서 `certlm.msc` → 신뢰할 수 있는 루트 인증 기관 → 인증서에 `IT Operations Center Root CA`가 보이면 됩니다. 또는 PowerShell에서:

```powershell
Get-ChildItem Cert:\LocalMachine\Root | Where-Object Subject -like "*IT Operations Center*"
```

### 도메인에 가입되지 않은 PC: 한 대씩

관리자 권한 명령 프롬프트(또는 PowerShell)에서:

```bat
certutil -addstore -f Root itops-root-ca.cer
```

파일을 더블클릭 → **인증서 설치** → 저장소 위치 **로컬 컴퓨터** → "모든 인증서를 다음 저장소에 저장" → **신뢰할 수 있는 루트 인증 기관**으로 해도 같습니다. 대수가 많으면 위 명령을 로그온 스크립트나 원격 관리 도구로 돌리세요.

### Firefox를 쓰는 PC

Firefox는 자체 인증서 저장소를 씁니다. 최신 버전은 윈도우 루트 인증서를 함께 읽지만, 경고가 뜨면 Firefox 정책(`policies.json` 또는 Firefox ADMX 템플릿)의 **Certificates → ImportEnterpriseRoots**를 켜 주세요. `about:config`에서 `security.enterprise_roots.enabled`를 `true`로 바꿔도 됩니다.

## 4. 접속 주소 바꾸기

- 바탕화면 바로가기와 안내문의 주소를 `https://서버주소/`로 바꿉니다. 예전 `http://` 주소로 들어와도 자동으로 https로 넘어가므로 급하게 바꾸지 않아도 됩니다.
- https로 접속하면 화면 위쪽에 **"윈도우 알림 받기"** 버튼이 보입니다. 담당자는 한 번 눌러 허용해 두세요.

## 인증서 갱신

| 인증서 | 기간 | 만료 전에 할 일 |
| --- | --- | --- |
| 서버 인증서 `server.crt` | 약 2년 3개월 | 같은 명령으로 `enable-https.sh`를 다시 실행 (직원 PC는 그대로) |
| 루트 인증서 `ca.crt` | 10년 | 새로 만들어 직원 PC에 다시 배포 |

만료일 확인:

```bash
sudo openssl x509 -in /etc/it-operations-center/tls/server.crt -noout -enddate
```

다시 실행할 때 직전 서버 인증서는 `server.crt.prev`, `server.key.prev`로 남겨 둡니다.

## 문제가 생기면

| 증상 | 확인할 것 |
| --- | --- |
| 브라우저 경고 "연결이 비공개로 설정되어 있지 않습니다" (`NET::ERR_CERT_AUTHORITY_INVALID`) | 그 PC에 루트 인증서가 들어갔는지(`certlm.msc`), `gpupdate /force` 후 브라우저 재시작 |
| 경고 코드가 `NET::ERR_CERT_COMMON_NAME_INVALID` | 접속한 주소가 인증서에 없음. 그 주소를 포함해 `enable-https.sh`를 다시 실행 |
| 접속이 안 됨(시간 초과) | 사내 방화벽에서 443/TCP 허용, 서버에서 `sudo ss -ltnp \| grep :443` |
| 403 Forbidden | 직원 PC IP가 Nginx `allow` 대역 밖. `/etc/nginx/sites-available/it-operations-center`의 `allow` 줄 수정 후 `sudo nginx -t && sudo systemctl reload nginx` |
| 담당자 로그인이 바로 풀림 | https 주소로 접속했는지 확인. `COOKIE_SECURE=true`에서는 http로는 로그인이 유지되지 않습니다 |

### http로 되돌리기

```bash
sudo cp /opt/it-operations-center/repo/deploy/nginx/it-operations-center.conf /etc/nginx/sites-available/it-operations-center
sudo sed -i 's/server_name it.example.local;/server_name _;/' /etc/nginx/sites-available/it-operations-center   # 또는 사내 주소
sudo sed -i 's/^COOKIE_SECURE=.*/COOKIE_SECURE=false/' /etc/it-operations-center.env
sudo nginx -t && sudo systemctl reload nginx && sudo systemctl restart it-operations-center
```

고쳐 둔 `allow` 줄이 있었다면 다시 고쳐 주세요. 직원 PC의 루트 인증서는 그대로 두어도 문제없습니다.
