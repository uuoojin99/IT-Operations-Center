'use client';

import { useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { shortDateTime } from '@/lib/format';
import type { MyRequest } from './EmployeeApp';

type Key = { token: string; name: string; ext: string };
type Draft = { choice: '' | 'yes' | 'no'; rating: number; reason: string; error: string; sending: boolean };

const RATING_TEXT = ['', '매우 불만', '불만', '보통', '만족', '매우 만족'];

export default function ConfirmList({ requests, requesterKey, onDone }: { requests: MyRequest[]; requesterKey: Key; onDone: () => Promise<void> }) {
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [message, setMessage] = useState('');

  const draft = (id: number): Draft => drafts[id] ?? { choice: '', rating: 0, reason: '', error: '', sending: false };
  const patch = (id: number, p: Partial<Draft>) => setDrafts((cur) => ({ ...cur, [id]: { ...draft(id), ...cur[id], ...p } }));

  const send = async (r: MyRequest) => {
    const d = draft(r.id);
    patch(r.id, { sending: true, error: '' });
    try {
      await api(`/api/my-requests/${r.id}/confirm`, {
        method: 'POST',
        json: d.choice === 'yes' ? { ...requesterKey, resolved: true, rating: d.rating } : { ...requesterKey, resolved: false, reason: d.reason },
      });
      setMessage(d.choice === 'yes' ? `${r.number} 확인 완료. 의견 감사합니다.` : `${r.number} 재요청했어요. 담당자에게 다시 알림이 갔습니다.`);
      await onDone();
    } catch (e) {
      patch(r.id, { error: errorMessage(e) });
    } finally {
      patch(r.id, { sending: false });
    }
  };

  return (
    <>
      <h1 style={{ fontSize: 28, marginBottom: 6 }}>완료 확인</h1>
      <p className="muted" style={{ margin: '0 0 24px', fontSize: 16 }}>
        처리 결과를 보고 해결됐는지 알려 주세요. 3일 동안 답이 없으면 자동으로 종료됩니다.
      </p>
      {message && (
        <p className="alert ok" role="status">
          {message}
        </p>
      )}
      {!requests.length && <div className="empty" style={{ border: '1px dashed var(--field)', borderRadius: 12 }}>지금 확인할 요청이 없어요.</div>}
      <div className="stack" style={{ gap: 16, maxWidth: 760 }}>
        {requests.map((r) => {
          const d = draft(r.id);
          return (
            <section key={r.id} className="card stack" style={{ gap: 16, padding: 24 }}>
              <div>
                <div className="muted small">
                  {r.number} · {r.typeName}
                </div>
                {r.content && <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{r.content}</p>}
              </div>
              <dl className="kv" style={{ gridTemplateColumns: '88px 1fr', padding: 16, borderRadius: 10, background: 'var(--bg)' }}>
                <dt>원인</dt>
                <dd>{r.report?.cause ?? '-'}</dd>
                <dt>조치 내용</dt>
                <dd style={{ whiteSpace: 'pre-wrap' }}>{r.report?.action ?? '-'}</dd>
                <dt>담당자</dt>
                <dd>{r.assigneeName ?? '-'}</dd>
                <dt>해결 시각</dt>
                <dd>{shortDateTime(r.resolvedAt)}</dd>
              </dl>
              <fieldset style={{ border: 'none', margin: 0, padding: 0 }}>
                <legend style={{ fontWeight: 700, marginBottom: 10 }}>문제가 해결됐나요?</legend>
                <div className="row">
                  <button type="button" aria-pressed={d.choice === 'yes'} className={`btn ${d.choice === 'yes' ? 'primary' : ''}`} onClick={() => patch(r.id, { choice: 'yes' })}>
                    해결됐어요
                  </button>
                  <button type="button" aria-pressed={d.choice === 'no'} className={`btn ${d.choice === 'no' ? 'warn' : ''}`} onClick={() => patch(r.id, { choice: 'no' })}>
                    아직 안 돼요
                  </button>
                </div>
              </fieldset>
              {d.choice === 'yes' && (
                <div className="stack" style={{ gap: 10 }}>
                  <p style={{ margin: 0, fontWeight: 600, fontSize: 14 }}>처리에 얼마나 만족하셨나요?</p>
                  <div className="row" style={{ gap: 2 }}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-label={`${n}점`}
                        aria-pressed={d.rating === n}
                        onClick={() => patch(r.id, { rating: n })}
                        style={{ width: 44, height: 44, border: 'none', background: 'transparent', padding: 0, display: 'grid', placeItems: 'center' }}
                      >
                        <svg width="30" height="30" viewBox="0 0 24 24" fill={n <= d.rating ? '#e8a100' : 'none'} stroke={n <= d.rating ? '#b57d00' : '#8a93a3'} strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
                          <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" />
                        </svg>
                      </button>
                    ))}
                    <span className="muted small" style={{ marginLeft: 8 }}>
                      {d.rating ? RATING_TEXT[d.rating] : '별을 눌러 주세요'}
                    </span>
                  </div>
                  <button type="button" className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={!d.rating || d.sending} onClick={() => send(r)}>
                    확인 완료
                  </button>
                </div>
              )}
              {d.choice === 'no' && (
                <div className="stack" style={{ gap: 8 }}>
                  <label className="field">
                    <span>무엇이 아직 안 되나요?</span>
                    <textarea className="textarea" rows={2} value={d.reason} maxLength={1000} onChange={(e) => patch(r.id, { reason: e.target.value })} />
                  </label>
                  <button type="button" className="btn warn" style={{ alignSelf: 'flex-start' }} disabled={!d.reason.trim() || d.sending} onClick={() => send(r)}>
                    재요청 보내기
                  </button>
                  <p className="muted small" style={{ margin: 0 }}>
                    재요청하면 ‘처리 중’으로 돌아가고 담당자에게 다시 알림이 갑니다.
                  </p>
                </div>
              )}
              {d.error && (
                <p className="alert error" role="alert" style={{ margin: 0 }}>
                  {d.error}
                </p>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
