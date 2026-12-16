'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/client';

export default function LoginForm() {
  const router = useRouter();
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '48px 24px' }}>
      <form
        className="card stack"
        style={{ width: '100%', maxWidth: 400, padding: '36px 32px', gap: 14 }}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await api('/api/auth/login', { method: 'POST', json: { loginId, password } });
            router.replace('/staff/inbox');
            router.refresh();
          } catch (err) {
            setError(errorMessage(err));
            setBusy(false);
          }
        }}
      >
        <div className="row" style={{ gap: 10, fontWeight: 700, fontSize: 17 }}>
          <span style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--ink)', color: '#fff', display: 'grid', placeItems: 'center' }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 5h18v11H3zM8 20h8M12 16v4" />
            </svg>
          </span>
          IT 업무 센터
        </div>
        <h1 style={{ fontSize: 24 }}>담당자 로그인</h1>
        <p className="muted small" style={{ margin: 0 }}>
          접수함과 처리 기록은 IT 담당자만 볼 수 있어요.
        </p>
        <label className="field">
          <span>아이디</span>
          <input className="input" autoComplete="username" value={loginId} onChange={(e) => setLoginId(e.target.value)} required />
        </label>
        <label className="field">
          <span>비밀번호</span>
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && (
          <p className="alert error" role="alert" style={{ margin: 0 }}>
            {error}
          </p>
        )}
        <button type="submit" className="btn primary lg" disabled={busy}>
          {busy ? '확인 중…' : '로그인'}
        </button>
        <p className="muted small" style={{ margin: 0, textAlign: 'center' }}>
          직원 요청은 로그인 없이 <a href="/">요청 화면</a>에서 할 수 있어요.
        </p>
      </form>
    </div>
  );
}
