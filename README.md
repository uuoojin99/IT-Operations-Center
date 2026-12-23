# IT Operations Center

전화로 하던 사내 IT 요청을 웹페이지 하나로 옮긴 서비스입니다. 직원은 로그인 없이 요청하고, IT 담당자는 접수함에서 요청을 가져가 처리하고 기록합니다.

![담당자 접수함 화면](docs/images/staff-inbox.png)

> 이 문서의 화면은 모두 가상 데이터로 찍었습니다. 이름, 부서, 내선, IP는 실제 정보가 아닙니다.

**바로가기**: [처리 흐름](#처리-흐름) · [직원 화면](#직원-화면) · [담당자 화면](#담당자-화면) · [알림](#알림) · [서버에 설치](#서버에-설치) · [내 PC에서 실행](#내-pc에서-실행) · [기술 구성](#기술-구성)

## 주요 기능

- **로그인 없는 요청**: 유형을 고르고 내용을 적어 보내면 끝. 스크린샷은 Ctrl+V로 붙여 넣습니다.
- **요청자 정보 자동 입력**: 접속한 PC의 IP를 관리대장에서 찾아 이름·부서·내선·자리를 미리 채웁니다.
- **담당자가 직접 가져가기**: 여러 담당자가 접수함에서 각자 가져가고, 중간에 사유를 남기고 넘길 수 있습니다.
- **요청자와 대화**: 요청 안에서 담당자와 요청자가 메시지를 주고받습니다.
- **처리 보고서와 통계**: 건별 보고서가 쌓여 현황판과 일일·기간별 보고서가 됩니다.

## 처리 흐름

```mermaid
flowchart LR
  A[접수 대기] -->|담당자가 가져가기| B[처리 중]
  B -->|처리 보고서 작성| C[해결 완료]
  C -->|요청자 확인| D[종료]
  C -->|아직 안 돼요| B
```

- 요청자가 "아직 안 돼요"를 누르면 처리 중으로 돌아가고, 담당자 화면에 알림이 뜹니다.
- 해결 완료 후 3일 동안 요청자 확인이 없으면 자동으로 종료됩니다.
- 접수 대기가 30분을 넘으면 지연으로 표시됩니다.

## 직원 화면

주소는 `/`이고, 로그인이 필요 없습니다.

### 요청하기

유형을 고르고 내용과 스크린샷(이미지 3개, 하나에 10MB까지)을 넣어 보냅니다. 접속한 PC의 IP가 함께 기록됩니다.

![요청하기 화면](docs/images/employee-request.png)

### 내 요청

진행 단계를 보고 담당자와 대화합니다. 다른 PC에서 보낸 요청은 이름과 내선번호로 찾습니다.

![내 요청 화면](docs/images/employee-my-requests.png)

### 완료 확인

처리 결과를 보고 해결됐는지 답합니다. 해결됐으면 만족도를 남기고, 아니면 이유를 적어 재요청합니다.

![완료 확인 화면](docs/images/employee-confirm.png)

## 담당자 화면

주소는 `/staff`이고, 담당자 계정으로 로그인합니다. 권한관리는 관리자에게만 보입니다.

| 메뉴 | 주소 | 하는 일 |
| --- | --- | --- |
| 접수함 | `/staff/inbox` | 새 요청 확인, 가져가기, 같은 IP의 이전 요청 보기 (맨 위 화면) |
| 내 업무 | `/staff/mine` | 요청자와 대화, 담당자 변경, 처리 보고서 작성 후 해결 완료 |
| 처리 기록 | `/staff/records` | 기간·상태·유형·담당자·검색어로 모든 요청 찾기 |
| 현황 | `/staff/status` | 대기·지연·처리 중·오늘 처리량, 최근 14일 추이, 일일 현황 |
| 보고서 | `/staff/reports` | 일일·기간별 집계, CSV 내려받기, 인쇄·PDF |
| 관리대장 | `/staff/ledger` | IP별 이름·부서·내선·자리 등록, CSV 내려받기 |
| 권한관리 | `/staff/admin` | 담당자 계정과 역할, 요청 유형, 부서 목록 |

### 내 업무

맡은 요청을 열어 요청자와 대화하고, 필요하면 다른 담당자에게 넘깁니다.

![내 업무 화면](docs/images/staff-my-work.png)

"해결 완료 처리"를 누르면 처리 보고서를 씁니다. 저장하면 요청자 화면에 결과가 표시됩니다.

<img src="docs/images/staff-report-form.png" alt="처리 보고서 입력 칸" width="360">

### 현황

지금 쌓인 요청과 오늘 처리한 양을 봅니다. 아래로 내리면 날짜를 골라 시간대별 흐름과 그날 요청 목록을 볼 수 있습니다.

![현황 화면](docs/images/staff-status.png)

### 보고서

접수·해결 건수, 처리 시간, 만족도를 유형·부서·담당자별로 모읍니다. 같은 IP에서 3건 이상 요청한 자리도 따로 보여 줍니다.

![보고서 화면](docs/images/staff-reports.png)

### 관리대장

엑셀에서 복사해 여러 줄을 한꺼번에 등록할 수 있습니다. 직원이 정보를 다르게 적어 요청해도 관리대장은 바로 바뀌지 않고, "직원이 다르게 적은 정보"에서 담당자가 반영하거나 그대로 둡니다.

![관리대장 화면](docs/images/staff-ledger.png)

<details>
<summary>처리 기록, 권한관리 화면 보기</summary>

**처리 기록**

![처리 기록 화면](docs/images/staff-records.png)

**권한관리**

![권한관리 화면](docs/images/staff-admin.png)

</details>

## 알림

| 화면 | 알리는 일 | 방법 | 확인 간격 |
| --- | --- | --- | --- |
| 담당자 | 새 요청 | 알림음 + 화면 알림 | 10초 |
| 담당자 | 재요청, 요청자 메시지 | 화면 알림 | 10초 |
| 직원 | 담당자 메시지, 해결 완료 | 화면 알림 ("보기"를 누르면 그 요청으로 이동) | 내 요청 화면 10초, 그 밖에는 20초 |

- 다른 창을 보고 있으면 브라우저 탭 제목이 깜빡입니다.
- 윈도우 알림(화면 오른쪽 아래 팝업)은 https로 접속했을 때만 켤 수 있습니다. 화면에서 "윈도우 알림 받기"를 누르세요. https 적용 방법은 [docs/HTTPS.md](docs/HTTPS.md)에 있습니다.

## 서버에 설치

Ubuntu LTS 서버에 코드를 받은 뒤 스크립트를 실행합니다. 서버는 설치하거나 업데이트할 때만 GitHub에 연결합니다.

| 할 일 | 명령 |
| --- | --- |
| 설치 (처음 한 번) | `sudo /opt/it-operations-center/repo/deploy/install.sh` |
| 업데이트 | `sudo /opt/it-operations-center/repo/deploy/update.sh` |
| 이전 버전으로 되돌리기 | `sudo /opt/it-operations-center/repo/deploy/update.sh --rollback` |
| https 켜기 | `sudo /opt/it-operations-center/repo/deploy/enable-https.sh` |

- [docs/SETUP.md](docs/SETUP.md): 서버 준비, 코드 받기, 설치, 업데이트, 백업과 복구
- [docs/HTTPS.md](docs/HTTPS.md): https 적용, 직원 PC 인증서 배포

## 내 PC에서 실행

Node.js 22 이상과 PostgreSQL이 필요합니다. 빈 DB를 하나 만들어 두고 시작하세요.

```bash
npm install
cp .env.example .env.local             # DATABASE_URL, UPLOAD_DIR을 내 환경에 맞게 수정

# migrate와 create-admin은 .env.local을 읽지 않으므로 주소를 따로 넘깁니다
export DATABASE_URL=postgres://itops:비밀번호@127.0.0.1:5432/itops
npm run migrate
npm run create-admin -- 아이디 이름      # 첫 관리자 계정 (비밀번호는 입력창에서)

npm run dev                            # http://localhost:3000
```

윈도우 PowerShell에서는 `export` 대신 `$env:DATABASE_URL="postgres://..."`를 씁니다.

코드를 고친 뒤에는 아래 검사를 돌립니다. GitHub Actions도 PR과 main에서 같은 검사를 합니다.

```bash
npm run typecheck
npm test
npm run build
```

## 기술 구성

- **앱**: Next.js 16 (App Router, TypeScript). 화면과 API가 한 프로젝트에 있습니다.
- **DB**: PostgreSQL. `db/migrations/*.sql`을 `npm run migrate`가 순서대로 적용합니다.
- **서버**: Linux에 Node.js·PostgreSQL·Nginx를 직접 설치하고 systemd로 실행합니다.

| 폴더 | 내용 |
| --- | --- |
| `src/app` | 화면 주소와 API |
| `src/components` | 직원 화면(`employee`), 담당자 화면(`staff`) |
| `src/lib` | 요청 처리, 관리대장, 통계, 로그인 |
| `db/migrations` | DB 구조 변경 |
| `deploy` | 설치·업데이트·백업·https 스크립트, Nginx·systemd 설정 |
| `docs` | 설치와 https 안내, 화면 이미지 |
| `tests` | 자동 테스트 |
