export const URGENCIES = ['urgent', 'high', 'normal', 'low'] as const;
export type Urgency = (typeof URGENCIES)[number];

export const URGENCY_LABEL: Record<Urgency, string> = {
  urgent: '긴급',
  high: '높음',
  normal: '보통',
  low: '낮음',
};

export const STATUSES = ['new', 'in_progress', 'resolved', 'closed'] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<Status, string> = {
  new: '접수 대기',
  in_progress: '처리 중',
  resolved: '해결 완료',
  closed: '종료',
};

export const ROLES = ['admin', 'agent'] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABEL: Record<Role, string> = { admin: '관리자', agent: '담당자' };

export const EVENT_LABEL: Record<string, string> = {
  created: '접수',
  taken: '가져가기',
  transferred: '담당자 변경',
  memo: '담당자 메시지',
  status: '상태 변경',
  updated: '수정',
  requester_reply: '요청자 답변',
  requester_message: '요청자 메시지',
};

/** 해결 완료 후 요청자 확인이 없으면 자동 종료하기까지의 일수 */
export const AUTO_CLOSE_DAYS = 3;

/** 접수 대기 상태로 이 시간(분)이 지나면 지연으로 표시 */
export const DELAY_MINUTES = 30;

export const MAX_ATTACHMENTS = 3;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const ALLOWED_ATTACHMENT_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

export function isUrgency(v: unknown): v is Urgency {
  return typeof v === 'string' && (URGENCIES as readonly string[]).includes(v);
}
export function isStatus(v: unknown): v is Status {
  return typeof v === 'string' && (STATUSES as readonly string[]).includes(v);
}
export function isRole(v: unknown): v is Role {
  return typeof v === 'string' && (ROLES as readonly string[]).includes(v);
}
