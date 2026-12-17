'use client';

import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '@/lib/client';
import { MAX_ATTACHMENTS, MAX_ATTACHMENT_BYTES } from '@/lib/constants';
import { fileSize } from '@/lib/format';
import type { Meta, Requester, RequesterSource } from './EmployeeApp';

type Props = {
  meta: Meta | null;
  token: string;
  requester: Requester | null;
  source: RequesterSource;
  onSaveRequester: (r: Requester) => void;
  onSubmitted: () => void;
  onGoMine: () => void;
};

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

export default function RequestForm({ meta, token, requester, source, onSaveRequester, onSubmitted, onGoMine }: Props) {
  const [typeId, setTypeId] = useState('');
  const [content, setContent] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [editInfo, setEditInfo] = useState(!requester);
  const [info, setInfo] = useState<Requester>(requester ?? { name: '', dept: '', ext: '', location: '' });
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<{ number: string; typeName: string; content: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const touched = useRef(false);

  // 관리대장 정보는 화면이 뜬 뒤에 도착합니다. 직원이 아직 손대지 않았으면 그 값으로 채웁니다.
  useEffect(() => {
    if (touched.current || !requester) return;
    setInfo(requester);
    setEditInfo(false);
  }, [requester]);

  const setField = (k: keyof Requester, v: string) => {
    touched.current = true;
    setInfo((cur) => ({ ...cur, [k]: v }));
  };

  const type = meta?.types.find((t) => String(t.id) === typeId);
  const infoOk = info.name.trim() && info.dept.trim();

  const addFiles = (list: File[]) => {
    const images = list.filter((f) => IMAGE_TYPES.includes(f.type));
    if (images.length < list.length) setError('스크린샷 같은 이미지 파일만 첨부할 수 있어요.');
    const tooBig = images.find((f) => f.size > MAX_ATTACHMENT_BYTES);
    if (tooBig) {
      setError('첨부파일은 하나에 10MB까지 올릴 수 있어요.');
      return;
    }
    setFiles((cur) => [...cur, ...images].slice(0, MAX_ATTACHMENTS));
  };

  // 캡처한 화면을 Ctrl+V로 붙여 넣으면 첨부합니다.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = Array.from(e.clipboardData?.files ?? []);
      if (items.length) {
        e.preventDefault();
        addFiles(items.map((f, i) => (f.name && f.name !== 'image.png' ? f : new File([f], `화면캡처_${Date.now()}_${i + 1}.png`, { type: f.type }))));
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const submit = async () => {
    setError('');
    if (!typeId) return setError('요청 유형을 골라 주세요.');
    if (!infoOk) {
      setEditInfo(true);
      return setError('이름과 부서를 입력해 주세요.');
    }
    const cleanInfo = { name: info.name.trim(), dept: info.dept.trim(), ext: info.ext.trim(), location: info.location.trim() };
    onSaveRequester(cleanInfo);
    const form = new FormData();
    form.set('typeId', typeId);
    form.set('content', content);
    form.set('name', cleanInfo.name);
    form.set('dept', cleanInfo.dept);
    form.set('ext', cleanInfo.ext);
    form.set('location', cleanInfo.location);
    form.set('token', token);
    files.forEach((f) => form.append('files', f, f.name));
    setSending(true);
    try {
      const res = await fetch('/api/requests', { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? '요청을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.');
      setDone({ number: data.number, typeName: type?.name ?? '', content });
      setTypeId('');
      setContent('');
      setFiles([]);
      setEditInfo(false);
      onSubmitted();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  if (done) {
    return (
      <section className="card" style={{ maxWidth: 560, margin: '24px auto 0', padding: '36px 32px', textAlign: 'center' }}>
        <span style={{ width: 56, height: 56, margin: '0 auto 16px', borderRadius: 28, background: 'var(--ok-soft)', color: 'var(--ok)', display: 'grid', placeItems: 'center' }}>
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
        <h1 style={{ fontSize: 24, marginBottom: 6 }}>요청이 접수되었어요</h1>
        <p className="muted" style={{ margin: '0 0 20px' }}>
          요청번호 <b style={{ color: 'var(--ink)' }}>{done.number}</b>
        </p>
        <dl className="kv" style={{ padding: 16, borderRadius: 10, background: 'var(--bg)', textAlign: 'left', marginBottom: 20 }}>
          <dt>유형</dt>
          <dd>{done.typeName}</dd>
          {done.content && (
            <>
              <dt>내용</dt>
              <dd style={{ whiteSpace: 'pre-wrap' }}>{done.content}</dd>
            </>
          )}
          <dt>요청자</dt>
          <dd>{[info.name, info.dept, info.ext && `내선 ${info.ext}`, info.location].filter(Boolean).join(' · ')}</dd>
          {meta?.ip && (
            <>
              <dt>접속 IP</dt>
              <dd>{meta.ip}</dd>
            </>
          )}
        </dl>
        <p className="muted small" style={{ margin: '0 0 24px' }}>
          담당자가 요청을 가져가면 ‘내 요청’에서 진행 상태와 메모를 볼 수 있어요.
        </p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn primary" onClick={onGoMine}>
            내 요청 보기
          </button>
          <button type="button" className="btn" onClick={() => setDone(null)}>
            새 요청 하기
          </button>
        </div>
      </section>
    );
  }

  return (
    <>
      <h1 style={{ fontSize: 28, marginBottom: 6 }}>무엇을 도와드릴까요?</h1>
      <p className="muted" style={{ margin: '0 0 24px', fontSize: 16 }}>
        요청 유형을 고르고 필요한 내용을 적어 주세요. IT 담당자 화면에 바로 뜹니다.
      </p>
      <div className="split">
        <section className="card main stack" style={{ gap: 14 }}>
          <h2 style={{ fontSize: 16 }}>어떤 도움이 필요하세요?</h2>
          <label className="field">
            <span>요청 유형</span>
            <select className="select" value={typeId} onChange={(e) => setTypeId(e.target.value)} disabled={!meta}>
              <option value="">{meta ? '눌러서 유형을 고르세요' : '유형 목록을 불러오는 중…'}</option>
              {meta?.types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            {type?.description && <small className="muted small">예: {type.description}</small>}
          </label>
          <label className="field">
            <span>
              자세한 내용 <span className="muted" style={{ fontWeight: 400 }}>(선택)</span>
            </span>
            <textarea
              className="textarea"
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              maxLength={4000}
              placeholder="오류 메시지, 언제부터 그랬는지 등을 적어 주시면 더 빨리 처리돼요."
            />
          </label>
          <div className="row">
            {files.map((f, i) => (
              <span key={i} className="row small" style={{ gap: 6, padding: '6px 10px', borderRadius: 8, background: '#eef2fb' }}>
                {f.name} · {fileSize(f.size)}
                <button type="button" className="btn ghost sm" aria-label={`${f.name} 첨부 빼기`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>
                  빼기
                </button>
              </span>
            ))}
            {files.length < MAX_ATTACHMENTS && (
              <>
                <button type="button" className="btn" style={{ borderStyle: 'dashed' }} onClick={() => fileInput.current?.click()}>
                  스크린샷 첨부
                </button>
                <span className="muted small">캡처한 화면을 Ctrl+V로 붙여 넣어도 됩니다.</span>
              </>
            )}
            <input
              ref={fileInput}
              type="file"
              accept={IMAGE_TYPES.join(',')}
              multiple
              hidden
              onChange={(e) => {
                addFiles(Array.from(e.target.files ?? []));
                e.target.value = '';
              }}
            />
          </div>
        </section>

        <aside className="side stack" style={{ gap: 16 }}>
          <section className="card">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <h2 style={{ fontSize: 16 }}>요청자 정보</h2>
              {requester && (
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => {
                    if (editInfo && infoOk) onSaveRequester({ ...info, name: info.name.trim(), dept: info.dept.trim() });
                    setEditInfo(!editInfo);
                  }}
                >
                  {editInfo ? '저장' : '변경'}
                </button>
              )}
            </div>
            {editInfo ? (
              <div className="stack" style={{ gap: 10 }}>
                <label className="field">
                  <span>이름</span>
                  <input className="input" value={info.name} maxLength={50} onChange={(e) => setField('name', e.target.value)} autoComplete="name" />
                </label>
                <label className="field">
                  <span>부서</span>
                  <input className="input" list="dept-list" value={info.dept} maxLength={50} onChange={(e) => setField('dept', e.target.value)} />
                  <datalist id="dept-list">
                    {meta?.departments.map((d) => <option key={d} value={d} />)}
                  </datalist>
                </label>
                <label className="field">
                  <span>내선번호</span>
                  <input className="input" inputMode="numeric" value={info.ext} maxLength={20} onChange={(e) => setField('ext', e.target.value)} />
                </label>
                <label className="field">
                  <span>자리 위치</span>
                  <input className="input" value={info.location} maxLength={100} placeholder="예: 3층 B-12" onChange={(e) => setField('location', e.target.value)} />
                </label>
                <p className="muted small" style={{ margin: 0 }}>
                  {source === 'ledger'
                    ? '바꾼 정보는 이 PC에 저장되고, IT 담당자가 확인한 뒤 관리대장에도 반영돼요.'
                    : '이 PC에 저장되어 다음 요청부터 자동으로 채워집니다.'}
                </p>
              </div>
            ) : (
              <>
                <dl className="kv" style={{ gridTemplateColumns: '64px 1fr', fontSize: 15 }}>
                  <dt>이름</dt>
                  <dd style={{ fontWeight: 600 }}>{info.name}</dd>
                  <dt>부서</dt>
                  <dd>{info.dept}</dd>
                  <dt>내선</dt>
                  <dd>{info.ext || '-'}</dd>
                  <dt>자리</dt>
                  <dd>{info.location || '-'}</dd>
                </dl>
                <p className="muted small" style={{ margin: '12px 0 0' }}>
                  {source === 'ledger'
                    ? 'IT 관리대장에 등록된 이 자리 정보예요. 다르면 ‘변경’을 눌러 고쳐 주세요.'
                    : '이 PC에 저장된 정보예요. 다음 요청부터 자동으로 채워집니다.'}
                </p>
              </>
            )}
          </section>

          <section className="card stack">
            {meta?.ip && (
              <p className="small" style={{ margin: 0, padding: '10px 12px', borderRadius: 8, background: 'var(--bg)', color: 'var(--ink-2)' }}>
                이 PC의 IP <b>{meta.ip}</b>가 자동으로 함께 기록돼요.
              </p>
            )}
            {error && (
              <p className="alert error" role="alert" style={{ margin: 0 }}>
                {error}
              </p>
            )}
            <button type="button" className="btn primary lg" onClick={submit} disabled={sending || !typeId}>
              {sending ? '보내는 중…' : '요청 보내기'}
            </button>
            <p className="muted small" style={{ margin: 0, textAlign: 'center' }}>
              {!typeId ? '요청 유형을 먼저 골라 주세요.' : '보내면 IT 담당자 화면에 바로 표시됩니다.'}
            </p>
          </section>
        </aside>
      </div>
    </>
  );
}
