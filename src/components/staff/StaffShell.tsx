'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/client';
import { ROLE_LABEL, type Role } from '@/lib/constants';

export type Me = { id: number; loginId: string; name: string; role: Role };
type Summary = { newCount: number; mineCount: number; latestNewId: number; latestReplyId: number; latestMessageId: number };

type Ctx = { me: Me; notify: (msg: string) => void; summary: Summary | null };
const StaffContext = createContext<Ctx | null>(null);

export function useStaff(): Ctx {
  const ctx = useContext(StaffContext);
  if (!ctx) throw new Error('StaffShell 안에서만 쓸 수 있어요.');
  return ctx;
}

/** 새 요청을 알리는 짧은 소리. 파일 없이 브라우저에서 만듭니다. */
function chime() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    [880, 1175].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.type = 'sine';
      const t = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.32);
    });
    setTimeout(() => ctx.close(), 1000);
  } catch {
    // 소리를 낼 수 없는 환경이면 화면 알림만 보여 줍니다.
  }
}

const MENUS = [
  { href: '/staff/inbox', label: '접수함', icon: 'M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6z', badge: 'new' as const },
  { href: '/staff/mine', label: '내 업무', icon: 'M9 11l2 2 4-4M4 4h16v16H4z', badge: 'mine' as const },
  { href: '/staff/records', label: '처리 기록', icon: 'M4 6h16M4 12h16M4 18h10' },
  { href: '/staff/status', label: '현황', icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
  { href: '/staff/reports', label: '보고서', icon: 'M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h8' },
  { href: '/staff/ledger', label: '관리대장', icon: 'M4 4h16v16H4zM4 9h16M9 9v11' },
  { href: '/staff/admin', label: '권한관리', icon: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 3.5a4 4 0 0 1 0 7.5M22 21a7 7 0 0 0-4-6.3', adminOnly: true },
];

const POLL_MS = 10000;

export default function StaffShell({ me, children }: { me: Me; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [toast, setToast] = useState('');
  const [soundOn, setSoundOn] = useState(true);
  const seen = useRef<{ newId: number; replyId: number; messageId: number } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 4000);
  }, []);

  useEffect(() => {
    setSoundOn(localStorage.getItem('itops.sound') !== 'off');
  }, []);

  useEffect(() => {
    let stopped = false;
    const poll = async () => {
      try {
        const s = await api<Summary>('/api/staff/summary');
        if (stopped) return;
        setSummary(s);
        const prev = seen.current;
        if (prev) {
          const hasNew = s.latestNewId > prev.newId;
          const hasReply = s.latestReplyId > prev.replyId;
          const hasMessage = s.latestMessageId > prev.messageId;
          if (hasNew || hasReply || hasMessage) {
            if (localStorage.getItem('itops.sound') !== 'off') chime();
            notify(
              hasNew
                ? '새 요청이 들어왔어요.'
                : hasReply
                  ? '요청자가 재요청을 보냈어요. 내 업무를 확인해 주세요.'
                  : '요청자가 메시지를 보냈어요. 요청의 대화를 확인해 주세요.',
            );
            window.dispatchEvent(new Event('itops:refresh'));
          }
        }
        seen.current = {
          newId: Math.max(prev?.newId ?? 0, s.latestNewId),
          replyId: Math.max(prev?.replyId ?? 0, s.latestReplyId),
          messageId: Math.max(prev?.messageId ?? 0, s.latestMessageId),
        };
      } catch (e) {
        if ((e as { status?: number }).status === 401) router.replace('/staff/login');
      }
    };
    poll();
    const t = setInterval(poll, POLL_MS);
    const onFocus = () => poll();
    window.addEventListener('itops:poll', onFocus);
    return () => {
      stopped = true;
      clearInterval(t);
      window.removeEventListener('itops:poll', onFocus);
    };
  }, [notify, router]);

  const logout = async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    router.replace('/staff/login');
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    localStorage.setItem('itops.sound', next ? 'on' : 'off');
    if (next) chime();
  };

  return (
    <StaffContext.Provider value={{ me, notify, summary }}>
      <div style={{ minHeight: '100vh', display: 'flex', flexWrap: 'wrap', fontSize: 14 }}>
        <aside className="staff-nav" style={{ flex: '1 1 220px', background: '#fff', borderRight: '1px solid var(--line)', padding: '20px 12px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div className="row" style={{ gap: 10, fontWeight: 700, fontSize: 16, padding: '0 8px 16px' }}>
            <span style={{ width: 30, height: 30, borderRadius: 8, background: 'var(--ink)', color: '#fff', display: 'grid', placeItems: 'center' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 5h18v11H3zM8 20h8M12 16v4" />
              </svg>
            </span>
            IT 업무 센터
          </div>
          <nav aria-label="담당자 메뉴" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {MENUS.filter((m) => !m.adminOnly || me.role === 'admin').map((m) => {
              const on = pathname.startsWith(m.href);
              const n = m.badge === 'new' ? summary?.newCount : m.badge === 'mine' ? summary?.mineCount : 0;
              return (
                <Link
                  key={m.href}
                  href={m.href}
                  aria-current={on ? 'page' : undefined}
                  className="row"
                  style={{
                    gap: 10, minHeight: 42, padding: '0 10px', borderRadius: 8, textDecoration: 'none', flexWrap: 'nowrap',
                    background: on ? 'var(--accent-soft)' : 'transparent', color: on ? 'var(--accent)' : 'var(--ink-2)', fontWeight: on ? 700 : 500,
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={m.icon} />
                  </svg>
                  <span style={{ flex: 1 }}>{m.label}</span>
                  {n ? (
                    <span style={{ minWidth: 22, height: 20, padding: '0 6px', borderRadius: 10, background: m.badge === 'new' ? 'var(--warn)' : 'var(--accent)', color: '#fff', fontSize: 12, fontWeight: 700, display: 'inline-grid', placeItems: 'center' }}>
                      {n}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
          <div style={{ marginTop: 'auto', paddingTop: 16, borderTop: '1px solid var(--line-soft)' }} className="stack">
            <button type="button" className="btn sm" aria-pressed={soundOn} onClick={toggleSound}>
              {soundOn ? '새 요청 알림음 켜짐' : '새 요청 알림음 꺼짐'}
            </button>
            <div className="row" style={{ justifyContent: 'space-between', padding: '0 4px' }}>
              <div>
                <div style={{ fontWeight: 600 }}>{me.name}</div>
                <div className="muted" style={{ fontSize: 12 }}>{ROLE_LABEL[me.role]}</div>
              </div>
              <button type="button" className="btn ghost sm" onClick={logout}>
                로그아웃
              </button>
            </div>
          </div>
        </aside>
        <div style={{ flex: '999 1 560px', minWidth: 0, padding: '24px 28px 48px' }}>{children}</div>
      </div>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </StaffContext.Provider>
  );
}
