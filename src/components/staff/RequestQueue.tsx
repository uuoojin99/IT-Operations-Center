'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { DELAY_MINUTES, STATUS_LABEL, STATUSES, URGENCY_LABEL, type Status, type Urgency } from '@/lib/constants';
import { elapsed, isoDate, minutesSince, shortDateTime } from '@/lib/format';
import RequestDetail from './RequestDetail';
import { useStaff } from './StaffShell';

export type View = 'inbox' | 'mine' | 'records';

export type Row = {
  id: number;
  number: string;
  typeName: string;
  urgency: Urgency;
  content: string;
  requesterName: string;
  requesterDept: string;
  requesterExt: string;
  requesterLocation: string;
  clientIp: string;
  status: Status;
  assigneeId: number | null;
  assigneeName: string | null;
  createdAt: string;
  attachmentCount: number;
};

export type StaffMeta = {
  staff: { id: number; name: string; active: boolean; openCount: number }[];
  types: { id: number; name: string; active: boolean }[];
};

const TEXT: Record<View, { title: string; sub: string; empty: string }> = {
  inbox: { title: '접수함', sub: '새 요청이 실시간으로 들어와요. 직접 가져가서 처리하세요.', empty: '대기 중인 새 요청이 없어요.' },
  mine: { title: '내 업무', sub: '내가 맡은 요청이에요. 메모를 남기고 처리 보고서를 써서 해결 완료로 바꾸세요.', empty: '내가 맡은 요청이 없어요. 접수함에서 가져가 보세요.' },
  records: { title: '처리 기록', sub: '모든 요청과 처리 이력을 조건별로 찾아볼 수 있어요.', empty: '조건에 맞는 요청이 없어요.' },
};

type Filters = { status: string; typeId: string; assigneeId: string; q: string; from: string; to: string };

function monthStart(): string {
  const today = isoDate(new Date());
  return `${today.slice(0, 8)}01`;
}

export default function RequestQueue({ view }: { view: View }) {
  const { me, notify } = useStaff();
  const [rows, setRows] = useState<Row[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [meta, setMeta] = useState<StaffMeta | null>(null);
  const [selId, setSelId] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [filters, setFilters] = useState<Filters>({ status: '', typeId: '', assigneeId: '', q: '', from: monthStart(), to: '' });
  const [applied, setApplied] = useState<Filters>(filters);

  const loadMeta = useCallback(() => {
    api<StaffMeta>('/api/staff/meta').then(setMeta).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    const sp = new URLSearchParams({ view });
    if (view === 'records') {
      Object.entries(applied).forEach(([k, v]) => {
        if (v) sp.set(k, v);
      });
    }
    try {
      const data = await api<{ requests: Row[] }>(`/api/staff/requests?${sp}`);
      setRows(data.requests);
      setError('');
      setNow(Date.now());
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoaded(true);
    }
  }, [view, applied]);

  useEffect(() => {
    load();
    loadMeta();
    const onRefresh = () => {
      load();
      loadMeta();
    };
    window.addEventListener('itops:refresh', onRefresh);
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => {
      window.removeEventListener('itops:refresh', onRefresh);
      clearInterval(t);
    };
  }, [load, loadMeta]);

  const take = async (id: number) => {
    try {
      await api(`/api/staff/requests/${id}`, { method: 'POST', json: { action: 'take' } });
      notify('요청을 가져갔어요. 내 업무에서도 볼 수 있어요.');
      setSelId(id);
    } catch (e) {
      notify(errorMessage(e));
    }
    afterChange();
  };

  const afterChange = () => {
    load();
    loadMeta();
    window.dispatchEvent(new Event('itops:poll'));
  };

  const t = TEXT[view];
  // 접수함은 모두 미배정·접수 대기, 내 업무는 모두 내 담당이라 그 열을 뺍니다.
  const showAssignee = view === 'records';
  const showStatus = view !== 'inbox';
  const activeStaff = meta?.staff.filter((s) => s.active) ?? [];

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div>
        <h1 style={{ fontSize: 24 }}>{t.title}</h1>
        <p className="muted" style={{ margin: '4px 0 0' }}>
          {t.sub}
        </p>
      </div>

      {view === 'inbox' && activeStaff.length > 0 && (
        <div className="row small" style={{ gap: 8 }}>
          <span className="muted" style={{ marginRight: 4 }}>
            담당자별 처리 중
          </span>
          {activeStaff.map((s) => (
            <span key={s.id} style={{ padding: '4px 10px', borderRadius: 999, background: '#fff', border: '1px solid var(--line)' }}>
              {s.name} <b>{s.openCount}</b>
            </span>
          ))}
        </div>
      )}

      {view === 'records' && (
        <form
          className="card row"
          style={{ padding: '14px 16px', alignItems: 'flex-end' }}
          onSubmit={(e) => {
            e.preventDefault();
            setApplied(filters);
          }}
        >
          <label className="field small">
            <span>시작일</span>
            <input className="input" type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
          </label>
          <label className="field small">
            <span>종료일</span>
            <input className="input" type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
          </label>
          <label className="field small">
            <span>상태</span>
            <select className="select" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
              <option value="">전체</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="field small">
            <span>유형</span>
            <select className="select" value={filters.typeId} onChange={(e) => setFilters({ ...filters, typeId: e.target.value })}>
              <option value="">전체</option>
              {meta?.types.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field small">
            <span>담당자</span>
            <select className="select" value={filters.assigneeId} onChange={(e) => setFilters({ ...filters, assigneeId: e.target.value })}>
              <option value="">전체</option>
              {meta?.staff.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field small" style={{ flex: '1 1 200px' }}>
            <span>검색 (요청번호, 내용, 요청자, 부서, IP)</span>
            <input className="input" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} placeholder="예: 복합기, 재무팀, 10.10.3" />
          </label>
          <button type="submit" className="btn primary">
            찾기
          </button>
          <span className="muted small" style={{ paddingBottom: 12 }}>
            {rows.length}건
          </span>
        </form>
      )}

      {error && <p className="alert error">{error}</p>}

      <div className="split" style={{ gap: 18 }}>
        <div className="table-wrap main">
          <table className="table" style={{ minWidth: view === 'records' ? 760 : 560 }}>
            <thead>
              <tr>
                <th scope="col" style={{ width: '10%' }}>긴급도</th>
                <th scope="col" style={{ width: view === 'records' ? '31%' : '42%' }}>요청</th>
                <th scope="col" style={{ width: '22%' }}>요청자</th>
                {showAssignee && <th scope="col" style={{ width: '11%' }}>담당자</th>}
                {showStatus && <th scope="col" style={{ width: '11%' }}>상태</th>}
                <th scope="col" style={{ width: '11%' }}>{view === 'records' ? '등록' : '경과'}</th>
                <th scope="col" style={{ width: view === 'records' ? '4%' : '15%' }}>
                  <span className="sr-only">동작</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const late = r.status === 'new' && minutesSince(r.createdAt, now) >= DELAY_MINUTES;
                return (
                  <tr key={r.id} className={r.id === selId ? 'selected' : undefined}>
                    <td>
                      <span className={`urg urg-${r.urgency}`}>{URGENCY_LABEL[r.urgency]}</span>
                    </td>
                    <td>
                      <button type="button" className="linkish" onClick={() => setSelId(r.id)}>
                        <span className="muted" style={{ display: 'block', fontSize: 12 }}>
                          {r.number}
                          {r.attachmentCount ? ` · 첨부 ${r.attachmentCount}` : ''}
                        </span>
                        <span className="title">{r.typeName}</span>
                        {r.content && (
                          <span className="muted" style={{ display: 'block', fontSize: 13, maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {r.content}
                          </span>
                        )}
                      </button>
                    </td>
                    <td>
                      <div>
                        {r.requesterName} · {r.requesterDept}
                      </div>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {[r.requesterExt && `내선 ${r.requesterExt}`, r.clientIp].filter(Boolean).join(' · ')}
                      </div>
                    </td>
                    {showAssignee && <td className={r.assigneeName ? undefined : 'muted'}>{r.assigneeName ?? '미배정'}</td>}
                    {showStatus && (
                      <td>
                        <span className={`chip st-${r.status}`} style={{ fontSize: 12 }}>
                          {STATUS_LABEL[r.status]}
                        </span>
                      </td>
                    )}
                    <td style={{ whiteSpace: 'nowrap', color: late ? 'var(--danger)' : undefined, fontWeight: late ? 700 : 400 }}>
                      {view === 'records' ? shortDateTime(r.createdAt) : elapsed(r.createdAt, now)}
                    </td>
                    <td>
                      {r.status === 'new' && (
                        <button type="button" className="btn primary sm" onClick={() => take(r.id)}>
                          가져가기
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {loaded && !rows.length && <p className="empty">{t.empty}</p>}
        </div>

        {selId !== null && (
          <RequestDetail
            key={selId}
            id={selId}
            me={me}
            meta={meta}
            onClose={() => setSelId(null)}
            onChanged={afterChange}
            notify={notify}
          />
        )}
      </div>
    </div>
  );
}
