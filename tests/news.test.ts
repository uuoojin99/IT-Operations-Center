import { describe, expect, it } from 'vitest';
import { findNews, snapshotOf, type MyRequest } from '@/components/employee/EmployeeApp';

const req = (id: number, status: MyRequest['status'], memos: string[] = []): MyRequest => ({
  id, number: `IT-2026-000${id}`, typeName: '기타', content: '', status, assigneeName: '김담당', createdAt: '2026-12-17T00:00:00Z',
  resolvedAt: null, rating: null, report: null,
  notes: memos.map((at) => ({ at, by: '김담당', kind: 'memo', content: '확인했어요' })),
});

describe('findNews', () => {
  it('처음 읽을 때는 알리지 않아요', () => {
    expect(findNews(null, [req(1, 'in_progress', ['2026-12-17T01:00:00Z'])])).toEqual([]);
  });

  it('새 담당자 메시지를 찾아요', () => {
    const prev = snapshotOf([req(1, 'in_progress', ['2026-12-17T01:00:00Z']), req(2, 'new')]);
    const now = [req(1, 'in_progress', ['2026-12-17T01:00:00Z', '2026-12-17T01:05:00Z']), req(2, 'new')];
    expect(findNews(prev, now).map((n) => [n.kind, n.request.id])).toEqual([['message', 1]]);
  });

  it('해결 완료로 바뀐 요청을 찾고, 새로 생긴 요청은 건너뛰어요', () => {
    const prev = snapshotOf([req(1, 'in_progress')]);
    const now = [req(1, 'resolved'), req(3, 'resolved', ['2026-12-17T02:00:00Z'])];
    expect(findNews(prev, now).map((n) => [n.kind, n.request.id])).toEqual([['resolved', 1]]);
  });
});
