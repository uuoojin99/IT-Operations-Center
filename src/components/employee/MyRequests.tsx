'use client';

import { useEffect, useState } from 'react';
import { ChatInput, ChatThread } from '@/components/Chat';
import { api, errorMessage } from '@/lib/client';
import { shortDateTime } from '@/lib/format';
import { hasUnread, statusLabelForRequester, type MyRequest, type Requester } from './EmployeeApp';

type Props = {
  requests: MyRequest[];
  error: string;
  requester: Requester | null;
  lookup: { name: string; ext: string } | null;
  onLookup: (l: { name: string; ext: string } | null) => void;
  onGoConfirm: () => void;
  requesterKey: { token: string; name: string; ext: string };
  seen: Record<string, string>;
  onSeen: (r: MyRequest) => void;
  onRefresh: () => Promise<void>;
  /** 알림의 '보기'를 누르면 이 요청을 열어요. */
  focusId?: number | null;
};

const STEPS = ['접수', '처리 중', '해결 완료', '확인 완료'];
const STEP_INDEX = { new: 0, in_progress: 1, resolved: 2, closed: 3 } as const;

export default function MyRequests({ requests, error, requester, lookup, onLookup, onGoConfirm, requesterKey, seen, onSeen, onRefresh, focusId }: Props) {
  const [sendError, setSendError] = useState('');
  const [selId, setSelId] = useState<number | null>(null);
  const [name, setName] = useState(lookup?.name ?? requester?.name ?? '');
  const [ext, setExt] = useState(lookup?.ext ?? requester?.ext ?? '');

  useEffect(() => {
    if (focusId) setSelId(focusId);
  }, [focusId]);

  useEffect(() => {
    if (requests.length && !requests.some((r) => r.id === selId)) setSelId(requests[0].id);
  }, [requests, selId]);

  const sel = requests.find((r) => r.id === selId) ?? null;
  const step = sel ? STEP_INDEX[sel.status] : 0;

  // 대화를 열어 둔 요청은 읽은 것으로 표시합니다.
  useEffect(() => {
    if (sel) onSeen(sel);
  }, [sel, onSeen]);

  const sendMessage = async (message: string) => {
    if (!sel) return false;
    setSendError('');
    try {
      await api(`/api/my-requests/${sel.id}/messages`, { method: 'POST', json: { ...requesterKey, message } });
      await onRefresh();
      return true;
    } catch (e) {
      setSendError(errorMessage(e));
      return false;
    }
  };

  return (
    <>
      <h1 style={{ fontSize: 28, marginBottom: 6 }}>내 요청</h1>
      <p className="muted" style={{ margin: '0 0 24px', fontSize: 16 }}>
        이 PC에서 보낸 요청이에요. 요청번호를 누르면 진행 상황을 볼 수 있어요.
      </p>
      {error && <p className="alert error">{error}</p>}
      <div className="split">
        <div className="main stack" style={{ gap: 16 }}>
          <div className="table-wrap">
            {requests.length ? (
              <table className="table" style={{ minWidth: 560 }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '22%' }}>요청번호</th>
                    <th scope="col" style={{ width: '40%' }}>내용</th>
                    <th scope="col" style={{ width: '22%' }}>상태</th>
                    <th scope="col" style={{ width: '16%' }}>등록</th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((r) => (
                    <tr key={r.id} className={r.id === selId ? 'selected' : undefined}>
                      <td>
                        <button type="button" className="linkish" style={{ color: 'var(--accent)', fontWeight: 600, textDecoration: 'underline' }} onClick={() => setSelId(r.id)}>
                          {r.number}
                        </button>
                        {r.id !== selId && hasUnread(r, seen) && (
                          <span className="chip st-new" style={{ marginLeft: 6, fontSize: 11 }}>
                            새 메시지
                          </span>
                        )}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{r.typeName}</div>
                        {r.content && (
                          <div className="muted small" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 320 }}>
                            {r.content}
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={`chip st-${r.status}`}>{statusLabelForRequester(r.status)}</span>
                      </td>
                      <td className="muted" style={{ whiteSpace: 'nowrap' }}>
                        {shortDateTime(r.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="empty">아직 보낸 요청이 없어요.</p>
            )}
          </div>

          <form
            className="card"
            style={{ padding: '16px 20px' }}
            onSubmit={(e) => {
              e.preventDefault();
              onLookup(name.trim() && ext.trim() ? { name: name.trim(), ext: ext.trim() } : null);
            }}
          >
            <h2 style={{ fontSize: 15, marginBottom: 4 }}>다른 PC에서 보낸 요청도 찾기</h2>
            <p className="muted small" style={{ margin: '0 0 12px' }}>
              이름과 내선번호가 모두 같은 요청을 함께 보여 드려요.
            </p>
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <label className="field" style={{ flex: '1 1 140px' }}>
                <span>이름</span>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label className="field" style={{ flex: '1 1 120px' }}>
                <span>내선번호</span>
                <input className="input" inputMode="numeric" value={ext} onChange={(e) => setExt(e.target.value)} />
              </label>
              <button type="submit" className="btn" style={{ color: 'var(--accent)', borderColor: 'var(--accent)' }}>
                조회
              </button>
            </div>
          </form>
        </div>

        {sel && (
          <aside className="card side stack" style={{ gap: 16 }}>
            <div>
              <div className="muted small">
                {sel.number} · {sel.typeName}
              </div>
              {sel.content && <p style={{ margin: '6px 0 8px', whiteSpace: 'pre-wrap' }}>{sel.content}</p>}
              <span className={`chip st-${sel.status}`}>{statusLabelForRequester(sel.status)}</span>
            </div>
            <ol style={{ margin: 0, padding: 0, listStyle: 'none' }} className="stack">
              {STEPS.map((label, i) => (
                <li key={label} className="row" style={{ gap: 10, fontSize: 14, color: i <= step ? 'var(--ink)' : 'var(--sub)', fontWeight: i === step ? 700 : 400 }}>
                  <span
                    aria-hidden="true"
                    style={{ width: 14, height: 14, borderRadius: 7, border: `2px solid ${i <= step ? 'var(--accent)' : 'var(--field)'}`, background: i <= step ? 'var(--accent)' : '#fff' }}
                  />
                  {label}
                </li>
              ))}
            </ol>
            <dl className="kv">
              <dt>담당자</dt>
              <dd style={{ fontWeight: 600 }}>{sel.assigneeName ?? '배정 전'}</dd>
              <dt>등록</dt>
              <dd>{shortDateTime(sel.createdAt)}</dd>
            </dl>
            <section className="stack" style={{ gap: 8 }} aria-label="담당자와 대화">
              <h3 style={{ fontSize: 14 }}>담당자와 대화</h3>
              <ChatThread
                items={sel.notes}
                viewer="requester"
                empty="아직 대화가 없어요. 궁금한 점이나 추가로 알릴 내용을 남기면 담당자 화면에 바로 알림이 가요."
              />
              {sel.status !== 'closed' ? (
                <ChatInput placeholder="담당자에게 보낼 메시지 (Enter로 보내기)" onSend={sendMessage} />
              ) : (
                <p className="muted small" style={{ margin: 0 }}>종료된 요청이에요. 문제가 다시 생기면 새 요청을 보내 주세요.</p>
              )}
              {sendError && (
                <p className="alert error small" role="alert" style={{ margin: 0 }}>
                  {sendError}
                </p>
              )}
            </section>
            {sel.status === 'resolved' && (
              <button type="button" className="btn primary" onClick={onGoConfirm}>
                완료 확인하기
              </button>
            )}
            {sel.rating && (
              <p className="muted small" style={{ margin: 0 }}>
                확인 완료 · 만족도 <b style={{ color: 'var(--ink)' }}>{sel.rating}점</b>
              </p>
            )}
          </aside>
        )}
      </div>
    </>
  );
}
