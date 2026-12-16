'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { AUTO_CLOSE_DAYS, EVENT_LABEL, STATUS_LABEL, URGENCIES, URGENCY_LABEL, type Status } from '@/lib/constants';
import { fileSize, shortDateTime } from '@/lib/format';
import type { Row, StaffMeta } from './RequestQueue';
import type { Me } from './StaffShell';

type Detail = Row & {
  typeId: number;
  resolvedAt: string | null;
  closedAt: string | null;
  rating: number | null;
  attachments: { id: number; name: string; size: number }[];
  report: { cause: string; action: string; parts: string; minutes: number; staffName: string } | null;
  events: { id: number; at: string; by: string; kind: string; content: string }[];
  sameIp: { id: number; number: string; typeName: string; content: string; status: Status; createdAt: string }[];
};

type Props = {
  id: number;
  me: Me;
  meta: StaffMeta | null;
  onClose: () => void;
  onChanged: () => void;
  notify: (msg: string) => void;
};

export default function RequestDetail({ id, me, meta, onClose, onChanged, notify }: Props) {
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<'' | 'transfer' | 'resolve'>('');
  const [memo, setMemo] = useState('');
  const [transfer, setTransfer] = useState({ toStaffId: '', reason: '' });
  const [report, setReport] = useState({ cause: '', actionTaken: '', parts: '', minutes: '' });

  const load = useCallback(async () => {
    try {
      const data = await api<{ request: Detail }>(`/api/staff/requests/${id}`);
      setD(data.request);
      setError('');
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id]);

  useEffect(() => {
    load();
    window.addEventListener('itops:refresh', load);
    return () => window.removeEventListener('itops:refresh', load);
  }, [load]);

  const act = async (body: Record<string, unknown>, done?: string) => {
    setBusy(true);
    setError('');
    try {
      const data = await api<{ request: Detail }>(`/api/staff/requests/${id}`, { method: 'POST', json: body });
      setD(data.request);
      setPanel('');
      if (done) notify(done);
      onChanged();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      load();
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!d) {
    return (
      <aside className="card side" aria-label="요청 상세">
        {error ? <p className="alert error">{error}</p> : <p className="muted">불러오는 중…</p>}
      </aside>
    );
  }

  const isMine = d.assigneeId === me.id;
  const canManage = isMine || me.role === 'admin';
  const transferTargets = (meta?.staff ?? []).filter((s) => s.active && s.id !== d.assigneeId);

  return (
    <aside className="card side stack" aria-label="요청 상세" style={{ gap: 14, padding: 18, flexBasis: 380 }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'nowrap' }}>
        <div>
          <div className="muted" style={{ fontSize: 12 }}>
            {d.number} · 등록 {shortDateTime(d.createdAt)}
          </div>
          <h2 style={{ fontSize: 18, margin: '2px 0 6px' }}>{d.typeName}</h2>
          <div className="row" style={{ gap: 6 }}>
            <span className={`urg urg-${d.urgency}`}>{URGENCY_LABEL[d.urgency]}</span>
            <span className={`chip st-${d.status}`} style={{ fontSize: 12 }}>
              {STATUS_LABEL[d.status]}
            </span>
          </div>
        </div>
        <button type="button" className="btn ghost sm" aria-label="상세 닫기" onClick={onClose} style={{ background: 'var(--bg)' }}>
          닫기
        </button>
      </div>

      {d.content && <p style={{ margin: 0, padding: '10px 12px', borderRadius: 8, background: 'var(--bg)', whiteSpace: 'pre-wrap' }}>{d.content}</p>}

      {d.attachments.length > 0 && (
        <div className="row" style={{ gap: 8 }}>
          {d.attachments.map((a) => (
            <a key={a.id} href={`/api/attachments/${a.id}`} target="_blank" rel="noreferrer" style={{ display: 'block', width: 96 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/attachments/${a.id}`} alt={`첨부: ${a.name}`} style={{ width: 96, height: 72, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--line)' }} />
              <span className="muted" style={{ fontSize: 11 }}>{fileSize(a.size)}</span>
            </a>
          ))}
        </div>
      )}

      <dl className="kv" style={{ gridTemplateColumns: '70px 1fr' }}>
        <dt>요청자</dt>
        <dd style={{ fontWeight: 600 }}>
          {d.requesterName} · {d.requesterDept}
        </dd>
        <dt>내선</dt>
        <dd>{d.requesterExt || '-'}</dd>
        <dt>자리</dt>
        <dd>{d.requesterLocation || '-'}</dd>
        <dt>접속 IP</dt>
        <dd>
          {d.clientIp || '알 수 없음'} <span className="muted" style={{ fontSize: 12 }}>자동 기록</span>
        </dd>
        <dt>담당자</dt>
        <dd>{d.assigneeName ?? '미배정'}</dd>
      </dl>

      <div style={{ padding: 12, borderRadius: 10, border: '1px solid var(--line-soft)' }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>같은 IP의 이전 요청 {d.sameIp.length}건</div>
        {d.sameIp.length ? (
          <ul style={{ margin: 0, padding: 0, listStyle: 'none' }} className="stack small">
            {d.sameIp.map((x) => (
              <li key={x.id} className="row" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'nowrap' }}>
                <span>
                  {shortDateTime(x.createdAt).slice(0, 5)} · {x.typeName}
                  {x.content ? ` · ${x.content.slice(0, 24)}` : ''}
                </span>
                <span className="muted" style={{ whiteSpace: 'nowrap' }}>
                  {STATUS_LABEL[x.status]}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="muted small">이 PC에서 들어온 이전 요청이 없어요.</div>
        )}
      </div>

      <div className="row" style={{ gap: 10 }}>
        <label className="field small" style={{ flex: '1 1 150px' }}>
          <span>유형</span>
          <select className="select" value={d.typeId} disabled={busy || d.status === 'closed'} onChange={(e) => act({ action: 'update', typeId: Number(e.target.value) })}>
            {meta?.types
              .filter((t) => t.active || t.id === d.typeId)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              )) ?? <option value={d.typeId}>{d.typeName}</option>}
          </select>
        </label>
        <label className="field small" style={{ flex: '1 1 100px' }}>
          <span>긴급도</span>
          <select className="select" value={d.urgency} disabled={busy || d.status === 'closed'} onChange={(e) => act({ action: 'update', urgency: e.target.value })}>
            {URGENCIES.map((u) => (
              <option key={u} value={u}>
                {URGENCY_LABEL[u]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <p className="alert error" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      )}

      {d.status === 'new' && (
        <div className="row">
          <button type="button" className="btn primary" style={{ flex: '1 1 140px' }} disabled={busy} onClick={() => act({ action: 'take' }, '요청을 가져갔어요.')}>
            내가 가져가기
          </button>
          {me.role === 'admin' && (
            <button type="button" className="btn" style={{ flex: '1 1 140px' }} onClick={() => setPanel(panel === 'transfer' ? '' : 'transfer')}>
              담당자 지정
            </button>
          )}
        </div>
      )}

      {d.status === 'in_progress' && (
        <>
          <div className="row">
            {canManage && (
              <button type="button" className="btn primary" style={{ flex: '1 1 140px' }} onClick={() => setPanel(panel === 'resolve' ? '' : 'resolve')}>
                해결 완료 처리
              </button>
            )}
            {canManage && (
              <button type="button" className="btn" style={{ flex: '1 1 140px' }} onClick={() => setPanel(panel === 'transfer' ? '' : 'transfer')}>
                다른 담당자에게 넘기기
              </button>
            )}
          </div>
          {!canManage && <p className="muted small" style={{ margin: 0 }}>{d.assigneeName} 님이 처리 중인 요청이에요. 담당자 변경은 담당자 본인이나 관리자가 할 수 있어요.</p>}
        </>
      )}

      {panel === 'transfer' && (
        <form
          className="stack"
          style={{ padding: 14, borderRadius: 10, background: '#f7f8fa', border: '1px solid var(--line-soft)', gap: 8 }}
          onSubmit={async (e) => {
            e.preventDefault();
            const to = transfer.toStaffId || String(transferTargets[0]?.id ?? '');
            const name = transferTargets.find((s) => String(s.id) === to)?.name;
            if (await act({ action: 'transfer', toStaffId: Number(to), reason: transfer.reason }, `${name} 님에게 넘겼어요.`)) {
              setTransfer({ toStaffId: '', reason: '' });
            }
          }}
        >
          <strong>담당자 변경</strong>
          <label className="field small">
            <span>넘길 담당자</span>
            <select className="select" value={transfer.toStaffId || String(transferTargets[0]?.id ?? '')} onChange={(e) => setTransfer({ ...transfer, toStaffId: e.target.value })}>
              {transferTargets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} (처리 중 {s.openCount}건)
                </option>
              ))}
            </select>
          </label>
          <label className="field small">
            <span>사유 (이력에 남아요)</span>
            <input className="input" value={transfer.reason} maxLength={500} onChange={(e) => setTransfer({ ...transfer, reason: e.target.value })} placeholder="예: 네트워크 장비 담당이라 넘깁니다" />
          </label>
          <div className="row">
            <button type="submit" className="btn primary sm" disabled={busy || !transfer.reason.trim() || !transferTargets.length}>
              넘기기
            </button>
            <button type="button" className="btn ghost sm" onClick={() => setPanel('')}>
              취소
            </button>
          </div>
        </form>
      )}

      {panel === 'resolve' && (
        <form
          className="stack"
          style={{ padding: 14, borderRadius: 10, background: '#f7f8fa', border: '1px solid var(--line-soft)', gap: 8 }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (await act({ action: 'resolve', ...report }, '해결 완료로 바꿨어요. 요청자 화면에 결과가 표시돼요.')) {
              setReport({ cause: '', actionTaken: '', parts: '', minutes: '' });
            }
          }}
        >
          <strong>처리 보고서</strong>
          <label className="field small">
            <span>원인</span>
            <input className="input" value={report.cause} maxLength={1000} onChange={(e) => setReport({ ...report, cause: e.target.value })} placeholder="예: 메모리 접촉 불량" />
          </label>
          <label className="field small">
            <span>조치 내용</span>
            <textarea className="textarea" rows={2} value={report.actionTaken} maxLength={2000} onChange={(e) => setReport({ ...report, actionTaken: e.target.value })} placeholder="예: 메모리 재장착 후 부팅 테스트 3회 정상" />
          </label>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <label className="field small" style={{ flex: 2 }}>
              <span>사용 부품</span>
              <input className="input" value={report.parts} maxLength={500} onChange={(e) => setReport({ ...report, parts: e.target.value })} placeholder="없음" />
            </label>
            <label className="field small" style={{ flex: 1 }}>
              <span>소요 시간(분)</span>
              <input className="input" inputMode="numeric" value={report.minutes} onChange={(e) => setReport({ ...report, minutes: e.target.value.replace(/\D/g, '') })} placeholder="30" />
            </label>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 12 }}>
            저장하면 요청자 화면에 처리 결과가 뜨고, 요청자가 해결 여부를 확인합니다.
          </p>
          <div className="row">
            <button type="submit" className="btn primary sm" disabled={busy || !report.cause.trim() || !report.actionTaken.trim()}>
              저장하고 해결 완료
            </button>
            <button type="button" className="btn ghost sm" onClick={() => setPanel('')}>
              취소
            </button>
          </div>
        </form>
      )}

      {d.report && (
        <div style={{ padding: 12, borderRadius: 10, background: '#f2f8f4', border: '1px solid #cfe6d8' }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>처리 보고서 · {d.report.staffName}</div>
          <dl className="kv small" style={{ gridTemplateColumns: '70px 1fr', fontSize: 13 }}>
            <dt>원인</dt>
            <dd>{d.report.cause}</dd>
            <dt>조치</dt>
            <dd style={{ whiteSpace: 'pre-wrap' }}>{d.report.action}</dd>
            <dt>부품</dt>
            <dd>{d.report.parts || '없음'}</dd>
            <dt>소요</dt>
            <dd>{d.report.minutes}분</dd>
          </dl>
          {d.status === 'resolved' && (
            <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--ok)' }}>
              요청자 확인 대기 중 · {AUTO_CLOSE_DAYS}일 동안 답이 없으면 자동 종료
            </p>
          )}
          {d.status === 'closed' && d.rating && <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--ok)' }}>요청자 확인 완료 · 만족도 {d.rating}점</p>}
        </div>
      )}

      {d.status !== 'closed' && (
        <form
          className="row"
          style={{ flexWrap: 'nowrap', gap: 8 }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (memo.trim() && (await act({ action: 'memo', memo }))) setMemo('');
          }}
        >
          <input className="input" aria-label="처리 메모" value={memo} maxLength={2000} onChange={(e) => setMemo(e.target.value)} placeholder="처리 메모 (요청자에게도 보여요)" />
          <button type="submit" className="btn sm" style={{ minHeight: 44, flex: 'none', whiteSpace: 'nowrap' }} disabled={busy || !memo.trim()}>
            추가
          </button>
        </form>
      )}

      <div>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>처리 이력</div>
        <ol style={{ margin: 0, padding: 0, listStyle: 'none' }} className="stack">
          {[...d.events].reverse().map((e) => (
            <li key={e.id} className="row small" style={{ gap: 10, flexWrap: 'nowrap', alignItems: 'flex-start' }}>
              <span className="muted" style={{ flex: 'none', width: 76 }}>
                {shortDateTime(e.at)}
              </span>
              <span>
                <b style={{ fontWeight: 600 }}>{EVENT_LABEL[e.kind] ?? e.kind}</b> · {e.by}
                <span style={{ display: 'block', color: 'var(--ink-2)', whiteSpace: 'pre-wrap' }}>{e.content}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </aside>
  );
}
