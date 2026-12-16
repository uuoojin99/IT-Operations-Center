# IT Operations Center

전화로 하던 사내 IT 요청을 웹페이지 하나로 옮긴 서비스입니다. 직원은 로그인 없이 요청하고, IT 담당자는 접수함에서 요청을 가져가 처리하고 기록합니다.

## 화면

| 누가 | 주소 | 하는 일 |
| --- | --- | --- |
| 직원 | `/` | 요청하기(유형 선택 + 내용 + 스크린샷), 내 요청, 완료 확인(해결됨/재요청, 만족도) |
| IT 담당자 | `/staff/inbox` | 접수함(새 요청 알림음), 가져가기 |
| IT 담당자 | `/staff/mine` | 내 업무: 메모, 담당자 변경(사유 기록), 처리 보고서 작성 후 해결 완료 |
| IT 담당자 | `/staff/records` | 처리 기록: 기간·상태·유형·담당자·검색어로 찾기 |
| 관리자 | `/staff/admin` | 담당자 계정·역할, 요청 유형(순서·기본 긴급도), 부서 목록 |

요청이 들어오면 접속한 PC의 IP가 자동으로 기록되고, 담당자 화면에서 같은 IP의 이전 요청을 함께 봅니다. 해결 완료 후 3일 동안 요청자 확인이 없으면 자동으로 종료됩니다.

## 처리 흐름

접수 대기 → (담당자가 가져가기) 처리 중 → (처리 보고서 작성) 해결 완료 → (요청자 확인) 종료

요청자가 "아직 안 돼요"를 누르면 처리 중으로 돌아가고, 담당자 화면에 알림이 뜹니다.

## 기술 구성

- Next.js 16 (App Router, TypeScript): 화면과 API를 한 프로젝트로
- PostgreSQL: `db/migrations/*.sql`을 `npm run migrate`로 순서대로 적용
- 서버: Linux에 Node.js·PostgreSQL·Nginx 직접 설치, systemd로 실행
- 설치: 서버에서 저장소를 받아 `deploy/install.sh` 한 번 실행
- 업데이트: 필요할 때 서버에서 `deploy/update.sh` 실행 (그때만 GitHub에 연결, 실패하면 이전 버전 유지)
- GitHub Actions는 PR과 main에서 타입 검사·테스트·빌드만 합니다.

설치와 업데이트 방법은 [docs/SETUP.md](docs/SETUP.md)에 있습니다.

## 내 PC에서 실행

```bash
cp .env.example .env.local        # DATABASE_URL 등을 내 환경에 맞게
npm install
npm run migrate
npm run create-admin -- 아이디 이름  # 첫 관리자 계정 (비밀번호는 입력창에서)
npm run dev                        # http://localhost:3000
```

`npm run migrate`와 `create-admin`은 `.env.local`을 읽지 않으므로 `DATABASE_URL`을 환경 변수로 넘겨 주세요.

## 검사

```bash
npm run typecheck
npm test
npm run build
```
