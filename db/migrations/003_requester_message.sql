-- 요청자도 진행 메모 칸에 메시지를 남길 수 있게 합니다 (담당자 ↔ 요청자 대화).
ALTER TABLE request_events DROP CONSTRAINT IF EXISTS request_events_kind_check;
ALTER TABLE request_events ADD CONSTRAINT request_events_kind_check
  CHECK (kind IN ('created', 'taken', 'transferred', 'memo', 'status', 'updated', 'requester_reply', 'requester_message'));
