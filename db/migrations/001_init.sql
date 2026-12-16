-- 사내 IT 요청 서비스 기본 구조

CREATE TABLE departments (
  id         serial PRIMARY KEY,
  name       text NOT NULL UNIQUE,
  floor      text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0
);

CREATE TABLE request_types (
  id              serial PRIMARY KEY,
  name            text NOT NULL UNIQUE,
  description     text NOT NULL DEFAULT '',
  default_urgency text NOT NULL CHECK (default_urgency IN ('urgent', 'high', 'normal', 'low')),
  sort_order      integer NOT NULL DEFAULT 0,
  active          boolean NOT NULL DEFAULT true
);

CREATE TABLE staff (
  id            serial PRIMARY KEY,
  login_id      text NOT NULL UNIQUE,
  name          text NOT NULL,
  password_hash text NOT NULL,
  role          text NOT NULL CHECK (role IN ('admin', 'agent')),
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id         text PRIMARY KEY,
  staff_id   integer NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_staff_idx ON sessions (staff_id);

-- 요청번호(IT-2026-0001) 연도별 일련번호
CREATE TABLE request_counters (
  year integer PRIMARY KEY,
  last integer NOT NULL
);

CREATE TABLE requests (
  id                 serial PRIMARY KEY,
  number             text NOT NULL UNIQUE,
  type_id            integer NOT NULL REFERENCES request_types(id),
  urgency            text NOT NULL CHECK (urgency IN ('urgent', 'high', 'normal', 'low')),
  content            text NOT NULL DEFAULT '',
  requester_name     text NOT NULL,
  requester_dept     text NOT NULL,
  requester_ext      text NOT NULL DEFAULT '',
  requester_location text NOT NULL DEFAULT '',
  client_ip          text NOT NULL DEFAULT '',
  client_token       text NOT NULL DEFAULT '',
  status             text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'resolved', 'closed')),
  assignee_id        integer REFERENCES staff(id),
  rating             smallint CHECK (rating BETWEEN 1 AND 5),
  created_at         timestamptz NOT NULL DEFAULT now(),
  taken_at           timestamptz,
  resolved_at        timestamptz,
  closed_at          timestamptz,
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX requests_status_idx ON requests (status, created_at DESC);
CREATE INDEX requests_assignee_idx ON requests (assignee_id, status);
CREATE INDEX requests_token_idx ON requests (client_token);
CREATE INDEX requests_requester_idx ON requests (requester_name, requester_ext);
CREATE INDEX requests_ip_idx ON requests (client_ip);

CREATE TABLE attachments (
  id            serial PRIMARY KEY,
  request_id    integer NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  original_name text NOT NULL,
  stored_name   text NOT NULL UNIQUE,
  mime_type     text NOT NULL,
  size_bytes    integer NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX attachments_request_idx ON attachments (request_id);

-- 처리 이력: 요청의 모든 변화를 한 줄씩 쌓습니다.
CREATE TABLE request_events (
  id         bigserial PRIMARY KEY,
  request_id integer NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_type text NOT NULL CHECK (actor_type IN ('requester', 'staff', 'system')),
  staff_id   integer REFERENCES staff(id),
  actor_name text NOT NULL,
  kind       text NOT NULL CHECK (kind IN ('created', 'taken', 'transferred', 'memo', 'status', 'updated', 'requester_reply')),
  content    text NOT NULL DEFAULT ''
);
CREATE INDEX request_events_request_idx ON request_events (request_id, created_at);

-- 건별 처리 보고서
CREATE TABLE reports (
  request_id integer PRIMARY KEY REFERENCES requests(id) ON DELETE CASCADE,
  cause      text NOT NULL,
  action     text NOT NULL,
  parts      text NOT NULL DEFAULT '',
  minutes    integer NOT NULL DEFAULT 0 CHECK (minutes >= 0),
  staff_id   integer NOT NULL REFERENCES staff(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 요청 유형 초안 9개 (권한관리 화면에서 수정)
INSERT INTO request_types (name, description, default_urgency, sort_order) VALUES
  ('보안',               '의심 메일 신고, 바이러스 의심, USB 사용 신청',   'urgent', 1),
  ('PC 고장·느림',        '부팅 안 됨, 블루스크린, 너무 느림',             'high',   2),
  ('인터넷·네트워크',      '인터넷 안 됨, 와이파이 끊김, 공유폴더 접속 불가', 'high',   3),
  ('계정·비밀번호',        '비밀번호 초기화, 계정 잠김, 신규 입사자 계정',    'high',   4),
  ('프린터·복합기',        '인쇄 안 됨, 용지 걸림, 스캔 설정',               'normal', 5),
  ('프로그램 설치·오류',    '업무 프로그램 설치, 오류 메시지, 라이선스',       'normal', 6),
  ('메일·메신저',          '메일 수신 안 됨, 용량 초과, 메신저 로그인',       'normal', 7),
  ('장비 신청·교체',       '모니터·마우스·키보드 요청, PC 교체',             'low',    8),
  ('기타',                '위에 없는 요청',                                'normal', 9);
