'use client';

import { useEffect, useRef, useState } from 'react';
import { shortDateTime } from '@/lib/format';

export type ChatItem = { at: string; by: string; kind: string; content: string };

/** 대화에 말풍선으로 보일 기록. 나머지(가져가기, 상태 변경 등)는 가운데 작은 글씨로 보여요. */
const REQUESTER_KINDS = new Set(['requester_message', 'requester_reply']);
const STAFF_KINDS = new Set(['memo']);
const SYSTEM_TEXT: Record<string, (i: ChatItem) => string> = {
  taken: (i) => `${i.by} 님이 요청을 맡았어요`,
  transferred: (i) => `담당자 변경 · ${i.content}`,
  status: (i) => i.content,
};

export function isChatKind(kind: string): boolean {
  return REQUESTER_KINDS.has(kind) || STAFF_KINDS.has(kind) || kind in SYSTEM_TEXT;
}

/**
 * 담당자와 요청자의 대화. viewer 쪽 말풍선이 오른쪽에 와요.
 */
export function ChatThread({ items, viewer, empty }: { items: ChatItem[]; viewer: 'staff' | 'requester'; empty: string }) {
  const end = useRef<HTMLDivElement>(null);
  const shown = items.filter((i) => isChatKind(i.kind));
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [shown.length]);
  if (!shown.length) return <p className="muted small" style={{ margin: 0 }}>{empty}</p>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360, overflowY: 'auto', padding: '2px 2px 4px' }} aria-live="polite">
      {shown.map((i, n) => {
        const fromRequester = REQUESTER_KINDS.has(i.kind);
        const fromStaff = STAFF_KINDS.has(i.kind);
        if (!fromRequester && !fromStaff) {
          return (
            <div key={n} className="muted" style={{ alignSelf: 'center', fontSize: 12, textAlign: 'center' }}>
              {SYSTEM_TEXT[i.kind](i)} · {shortDateTime(i.at)}
            </div>
          );
        }
        const mine = (viewer === 'requester') === fromRequester;
        return (
          <div key={n} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '85%' }}>
            <div className="muted" style={{ fontSize: 12, marginBottom: 2, textAlign: mine ? 'right' : 'left' }}>
              {mine ? '' : `${i.by}${fromStaff ? ' (IT 담당자)' : ''} · `}
              {shortDateTime(i.at)}
              {i.kind === 'requester_reply' ? ' · 완료 확인 답변' : ''}
            </div>
            <div
              style={{
                padding: '8px 12px', borderRadius: 12, whiteSpace: 'pre-wrap', fontSize: 14, wordBreak: 'break-word',
                background: mine ? 'var(--accent)' : 'var(--bg)', color: mine ? '#fff' : 'var(--ink)',
                border: mine ? 'none' : '1px solid var(--line-soft)',
                borderBottomRightRadius: mine ? 4 : 12, borderBottomLeftRadius: mine ? 12 : 4,
              }}
            >
              {i.content}
            </div>
          </div>
        );
      })}
      <div ref={end} />
    </div>
  );
}

/** 메시지 입력칸. Enter로 보내고 Shift+Enter로 줄을 바꿔요. */
export function ChatInput({ onSend, placeholder, disabled }: { onSend: (text: string) => Promise<boolean>; placeholder: string; disabled?: boolean }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const send = async () => {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    try {
      if (await onSend(t)) setText('');
    } finally {
      setSending(false);
    }
  };
  return (
    <form
      className="row"
      style={{ flexWrap: 'nowrap', gap: 8, alignItems: 'flex-end' }}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <textarea
        className="textarea"
        rows={2}
        aria-label={placeholder}
        value={text}
        maxLength={2000}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
        style={{ minHeight: 44 }}
      />
      <button type="submit" className="btn primary sm" style={{ minHeight: 44, flex: 'none' }} disabled={disabled || sending || !text.trim()}>
        보내기
      </button>
    </form>
  );
}
