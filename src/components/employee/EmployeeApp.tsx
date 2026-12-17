'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { chime, desktopNotify, desktopNotifyState, flashTitle, requestDesktopNotify } from '@/lib/alert';
import { api, errorMessage } from '@/lib/client';
import { STATUS_LABEL, type Status } from '@/lib/constants';
import { shortDateTime } from '@/lib/format';
import RequestForm from './RequestForm';
import MyRequests from './MyRequests';
import ConfirmList from './ConfirmList';

export type Requester = { name: string; dept: string; ext: string; location: string };
export type LedgerInfo = Requester & { updatedAt: string };
export type Meta = { types: { id: number; name: string; description: string }[]; departments: string[]; ip: string; ledger: LedgerInfo | null };
/** 요청자 정보를 어디서 가져왔는지: 관리대장, 이 PC에 저장한 값, 없음 */
export type RequesterSource = 'ledger' | 'local' | null;
type StoredRequester = Requester & { savedAt: string };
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
const SEEN_KEY = 'itops.seenMessages';

/** 요청별로 마지막으로 읽은 담당자 메시지 시각 */
function loadSeen(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

/** 이 요청에 아직 읽지 않은 담당자 메시지가 있는지 */
export function hasUnread(r: MyRequest, seen: Record<string, string>): boolean {
  const last = [...r.notes].reverse().find((n) => n.kind === 'memo');
  return !!last && last.at > (seen[r.id] ?? '');
}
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

function loadRequester(): StoredRequester | null {
  try {
    const v = JSON.parse(localStorage.getItem(REQUESTER_KEY) ?? 'null');
    if (v && typeof v.name === 'string' && typeof v.dept === 'string') {
      return { name: v.name, dept: v.dept, ext: v.ext ?? '', location: v.location ?? '', savedAt: typeof v.savedAt === 'string' ? v.savedAt : '' };
    }
  } catch {
    // 저장값이 깨졌으면 새로 입력받습니다.
  }
  return null;
}

/**
 * 관리대장과 이 PC에 저장한 정보 중 무엇을 미리 채울지 고릅니다.
 * 관리대장이 더 최근에 고쳐졌으면 관리대장을, 직원이 그 뒤에 직접 고쳤으면 직원이 고친 값을 씁니다.
 */
export function pickRequester(local: StoredRequester | null, ledger: LedgerInfo | null): { requester: Requester | null; source: RequesterSource } {
  const strip = (r: Requester): Requester => ({ name: r.name, dept: r.dept, ext: r.ext, location: r.location });
  if (ledger && (!local || !local.savedAt || local.savedAt < ledger.updatedAt)) return { requester: strip(ledger), source: 'ledger' };
  if (local) return { requester: strip(local), source: 'local' };
  return { requester: null, source: null };
}

/** 요청별 마지막 담당자 메시지 시각과 상태. 새로 읽은 목록과 비교해 알림을 띄웁니다. */
export type Snapshot = Record<number, { memoAt: string; status: Status }>;
export type News = { kind: 'message' | 'resolved'; request: MyRequest };

export function snapshotOf(requests: MyRequest[]): Snapshot {
  const snap: Snapshot = {};
  for (const r of requests) {
    const memo = r.notes.filter((n) => n.kind === 'memo').at(-1);
    snap[r.id] = { memoAt: memo?.at ?? '', status: r.status };
  }
  return snap;
}

/** 지난번에 읽은 뒤로 새로 온 담당자 메시지와 해결 완료. 처음 읽을 때(prev 없음)나 새로 생긴 요청은 알리지 않아요. */
export function findNews(prev: Snapshot | null, requests: MyRequest[]): News[] {
  if (!prev) return [];
  const now = snapshotOf(requests);
  const news: News[] = [];
  for (const r of requests) {
    const before = prev[r.id];
    if (!before) continue;
    if (now[r.id].memoAt > before.memoAt) news.push({ kind: 'message', request: r });
    else if (r.status === 'resolved' && before.status !== 'resolved') news.push({ kind: 'resolved', request: r });
  }
  return news;
}

const SOUND_KEY = 'itops.employeeSound';

type Tab = 'new' | 'mine' | 'confirm';

export function statusLabelForRequester(s: Status): string {
  return s === 'resolved' ? '해결 완료 · 확인 필요' : STATUS_LABEL[s];
}

export { shortDateTime };

export default function EmployeeApp() {
  const [tab, setTab] = useState<Tab>('new');
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState('');
  const [local, setLocal] = useState<StoredRequester | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaError, setMetaError] = useState('');
  const [mine, setMine] = useState<MyRequest[]>([]);
  const [lookup, setLookup] = useState<{ name: string; ext: string } | null>(null);
  const [listError, setListError] = useState('');
  const [seen, setSeen] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<{ text: string; requestId: number; goto: Tab } | null>(null);
  const [focusId, setFocusId] = useState<number | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const [desktop, setDesktop] = useState<string>('unsupported');
  const snapshot = useRef<Snapshot | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { requester, source } = useMemo(() => pickRequester(local, meta?.ledger ?? null), [local, meta]);

  useEffect(() => {
    setToken(loadToken());
    setLocal(loadRequester());
    setSeen(loadSeen());
    setSoundOn(localStorage.getItem(SOUND_KEY) !== 'off');
    setDesktop(desktopNotifyState());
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
      announce(findNews(snapshot.current, data.requests));
      snapshot.current = snapshotOf(data.requests);
    } catch (e) {
      setListError(errorMessage(e));
    }
    // announce는 상태를 바꾸는 함수만 쓰므로 의존성에 넣지 않아도 돼요.
  }, [token, requester, lookup]);

  // 조회 대상이 바뀌면(다른 이름·내선으로 찾기 등) 처음 읽는 것으로 보고 알리지 않아요.
  useEffect(() => {
    snapshot.current = null;
  }, [token, requester?.name, requester?.ext, lookup]);

  function announce(news: News[]) {
    if (!news.length) return;
    const first = news.find((n) => n.kind === 'message') ?? news[0];
    const r = first.request;
    const text =
      first.kind === 'message'
        ? `${r.assigneeName ?? 'IT 담당자'} 님이 메시지를 보냈어요 (${r.number})`
        : `${r.number} 처리가 끝났어요. 해결됐는지 확인해 주세요.`;
    if (localStorage.getItem(SOUND_KEY) !== 'off') chime();
    flashTitle(first.kind === 'message' ? '새 메시지' : '처리 완료');
    const goto: Tab = first.kind === 'message' ? 'mine' : 'confirm';
    const open = () => {
      setTab(goto);
      setFocusId(r.id);
      setToast(null);
    };
    const body = first.kind === 'message' ? r.notes.filter((n) => n.kind === 'memo').at(-1)?.content ?? '' : text;
    desktopNotify(first.kind === 'message' ? `IT 담당자 메시지 · ${r.number}` : 'IT 요청 처리 완료', body.slice(0, 120), open);
    setToast({ text: news.length > 1 ? `${text} 외 ${news.length - 1}건` : text, requestId: r.id, goto });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 10000);
  }

  useEffect(() => {
    if (!ready) return;
    refresh();
    // 담당자 메시지와 처리 결과를 보려고 새로 읽습니다. 내 요청(대화)을 보고 있을 때는 더 자주 읽어요.
    const t = setInterval(refresh, tab === 'mine' ? 10000 : 20000);
    return () => clearInterval(t);
  }, [ready, refresh, tab]);

  const markSeen = useCallback((r: MyRequest) => {
    const last = [...r.notes].reverse().find((n) => n.kind === 'memo');
    if (!last) return;
    setSeen((cur) => {
      if ((cur[r.id] ?? '') >= last.at) return cur;
      const next = { ...cur, [r.id]: last.at };
      localStorage.setItem(SEEN_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const saveRequester = (r: Requester) => {
    const stored = { ...r, savedAt: new Date().toISOString() };
    localStorage.setItem(REQUESTER_KEY, JSON.stringify(stored));
    setLocal(stored);
  };

  const pendingCount = useMemo(() => mine.filter((r) => r.status === 'resolved').length, [mine]);
  const unreadCount = useMemo(() => mine.filter((r) => hasUnread(r, seen)).length, [mine, seen]);
  const key = { token, name: lookup?.name ?? requester?.name ?? '', ext: lookup?.ext ?? requester?.ext ?? '' };

  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'new', label: '요청하기' },
    { id: 'mine', label: '내 요청', badge: unreadCount },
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
          <button
            type="button"
            className="btn ghost sm"
            aria-pressed={soundOn}
            onClick={() => {
              const next = !soundOn;
              setSoundOn(next);
              localStorage.setItem(SOUND_KEY, next ? 'on' : 'off');
              if (next) chime();
            }}
          >
            {soundOn ? '알림음 켜짐' : '알림음 꺼짐'}
          </button>
          {desktop === 'default' && (
            <button type="button" className="btn ghost sm" onClick={async () => setDesktop((await requestDesktopNotify()) ?? desktopNotifyState())}>
              윈도우 알림 받기
            </button>
          )}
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
            source={source}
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
            requesterKey={key}
            seen={seen}
            onSeen={markSeen}
            onRefresh={refresh}
            focusId={focusId}
          />
        )}
        {tab === 'confirm' && <ConfirmList requests={mine.filter((r) => r.status === 'resolved')} requesterKey={key} onDone={refresh} />}
      </main>
      {toast && (
        <div className="toast row" role="status" style={{ gap: 12, flexWrap: 'nowrap' }}>
          <span>{toast.text}</span>
          <button
            type="button"
            className="btn sm"
            onClick={() => {
              setTab(toast.goto);
              setFocusId(toast.requestId);
              setToast(null);
            }}
          >
            보기
          </button>
        </div>
      )}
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
