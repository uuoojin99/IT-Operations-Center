-- 관리대장: IP별 사용자·부서·내선·자리
-- 직원 요청 화면은 접속 IP로 이 표를 찾아 요청자 정보를 미리 채웁니다.

CREATE TABLE ledger (
  id         serial PRIMARY KEY,
  ip         text NOT NULL UNIQUE,
  name       text NOT NULL DEFAULT '',
  dept       text NOT NULL DEFAULT '',
  ext        text NOT NULL DEFAULT '',
  location   text NOT NULL DEFAULT '',
  memo       text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text NOT NULL DEFAULT ''
);
CREATE INDEX ledger_dept_idx ON ledger (dept);
