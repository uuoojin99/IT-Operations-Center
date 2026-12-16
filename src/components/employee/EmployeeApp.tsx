'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { STATUS_LABEL, type Status } from '@/lib/constants';
import { shortDateTime } from '@/lib/format';
import RequestForm from './RequestForm';
import MyRequests from './MyRequests';
import ConfirmList from './ConfirmList';

export type Requester = { name: string; dept: string; ext: string; location: string };
export type Meta = { types: { id: number; name: string; description: string }[]; departments: string[]; ip: string };
export type MyRequest = {
  id: number;
  number: string;
  typeName: string;
  content: string;
  status: Status;
  assigneeName: string | null;
  createdAt: string;
  resolvedAt: string | null;
  rating: number | null;
  report: { cause: string; action: string } | null;
  notes: { at: string; by: string; kind: string; content: string }[];
};

const REQUESTER_KEY = 'itops.requester';
const TOKEN_KEY = 'itops.token';

/** 이 PC를 알아보는 임의 값. http 사내망에서도 동작하도록 getRandomValues를 씁니다. */
function loadToken(): string {
  let t = localStorage.getItem(TOKEN_KEY);
  if (!t || !/^[0-9a-f]{32}$/.test(t)) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    t = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(TOKEN_KEY, t);
  }
  return t;
}

function loadRequester(): Requester | null {
  try {
    const v = JSON.parse(localStorage.getItem(REQUESTER_KEY) ?? 'null');
    if (v && typeof v.name === 'string' && typeof v.dept === 'string') {
      return { name: v.name, dept: v.dept, ext: v.ext ?? '', location: v.location ?? '' };
    }
  } catch {
    // 저장값이 깨졌으면 새로 입력받습니다.
  }
  return null;
}

type Tab = 'new' | 'mine' | 'confirm';

export function statusLabelForRequester(s: Status): string {
  return s === 'resolved' ? '해결 완료 · 확인 필요' : STATUS_LABEL[s];
}

export { shortDateTime };

export default function EmployeeApp() {
  const [tab, setTab] = useState<Tab>('new');
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState('');
  const [requester, setRequester] = useState<Requester | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaError, setMetaError] = useState('');
  const [mine, setMine] = useState<MyRequest[]>([]);
  const [lookup, setLookup] = useState<{ name: string; ext: string } | null>(null);
  const [listError, setListError] = useState('');

  useEffect(() => {
    setToken(loadToken());
    setRequester(loadRequester());
    setReady(true);
    api<Meta>('/api/meta')
      .then(setMeta)
      .catch((e) => setMetaError(errorMessage(e)));
  }, []);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const key = lookup ?? { name: requester?.name ?? '', ext: requester?.ext ?? '' };
      const data = await api<{ requests: MyRequest[] }>('/api/my-requests', {
        method: 'POST',
        json: { token, name: key.name, ext: key.ext },
      });
      setMine(data.requests);
      setListError('');
    } catch (e) {
      setListError(errorMessage(e));
    }
  }, [token, requester, lookup]);

  useEffect(() => {
    if (!ready) return;
    refresh();
    // 담당자 메모와 처리 결과를 보려고 1분마다 새로 읽습니다.
    const t = setInterval(refresh, 60000);
    return () => clearInterval(t);
  }, [ready, refresh]);

  const saveRequester = (r: Requester) => {
    localStorage.setItem(REQUESTER_KEY, JSON.stringify(r));
    setRequester(r);
  };

  const pendingCount = useMemo(() => mine.filter((r) => r.status === 'resolved').length, [mine]);
  const key = { token, name: lookup?.name ?? requester?.name ?? '', ext: lookup?.ext ?? requester?.ext ?? '' };

  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'new', label: '요청하기' },
    { id: 'mine', label: '내 요청' },
    { id: 'confirm', label: '완료 확인', badge: pendingCount },
  ];

  return (
    <div style={{ minHeight: '100vh' }}>
      <header style={{ background: '#fff', borderBottom: '1px solid var(--line)' }}>
        <div className="row" style={{ maxWidth: 1120, margin: '0 auto', padding: '10px 24px', minHeight: 64, gap: '8px 28px' }}>
          <div className="row" style={{ gap: 10, fontWeight: 700, fontSize: 18 }}>
            <span style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--accent)', color: '#fff', display: 'grid', placeItems: 'center' }}>
              <MonitorIcon />
            </span>
            IT 도움 요청
          </div>
          <nav aria-label="직원 메뉴" className="row" style={{ gap: 4, flex: '1 1 auto' }}>
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  if (t.id !== 'new') refresh();
                }}
                aria-current={tab === t.id ? 'page' : undefined}
                className="btn ghost"
                style={{
                  background: tab === t.id ? 'var(--accent-soft)' : 'transparent',
                  color: tab === t.id ? 'var(--accent)' : 'var(--ink-2)',
                  borderRadius: 8,
                }}
              >
                {t.label}
                {t.badge ? (
                  <span style={{ minWidth: 20, height: 20, padding: '0 6px', borderRadius: 10, background: 'var(--warn)', color: '#fff', fontSize: 12, fontWeight: 700, display: 'inline-grid', placeItems: 'center' }}>
                    {t.badge}
                  </span>
                ) : null}
              </button>
            ))}
          </nav>
          <a href="/staff/login" className="small" style={{ color: 'var(--sub)' }}>
            IT 담당자 로그인
          </a>
        </div>
      </header>

      <main style={{ maxWidth: 1120, margin: '0 auto', padding: '32px 24px 64px' }}>
        {metaError && <p className="alert error">{metaError}</p>}
        {tab === 'new' && ready && (
          <RequestForm
            meta={meta}
            token={token}
            requester={requester}
            onSaveRequester={saveRequester}
            onSubmitted={() => refresh()}
            onGoMine={() => setTab('mine')}
          />
        )}
        {tab === 'mine' && (
          <MyRequests
            requests={mine}
            error={listError}
            requester={requester}
            lookup={lookup}
            onLookup={(l) => setLookup(l)}
            onGoConfirm={() => setTab('confirm')}
          />
        )}
        {tab === 'confirm' && <ConfirmList requests={mine.filter((r) => r.status === 'resolved')} requesterKey={key} onDone={refresh} />}
      </main>
    </div>
  );
}

export function MonitorIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 5h18v11H3zM8 20h8M12 16v4" />
    </svg>
  );
}
