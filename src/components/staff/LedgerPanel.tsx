'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { shortDateTime } from '@/lib/format';
import {
  FIELD_LABEL, LEDGER_COLUMNS, parseLedgerText, sortLedger,
  type LedgerFields, type LedgerSortKey, type RequesterInfo,
} from '@/lib/ledger-shared';
import { useStaff } from './StaffShell';

type Entry = LedgerFields & {
  id: number;
  updatedAt: string;
  updatedBy: string;
  requestCount: number;
  suggestion: (RequesterInfo & { number: string; at: string; fields: (keyof RequesterInfo)[] }) | null;
};
type Unregistered = RequesterInfo & { ip: string; number: string; at: string; requestCount: number };

const EMPTY: LedgerFields = { ip: '', name: '', dept: '', ext: '', location: '', memo: '' };
const FIELDS: { key: keyof LedgerFields; label: string; max: number; flex: string; placeholder?: string }[] = [
  { key: 'ip', label: 'IP', max: 45, flex: '1 1 130px', placeholder: '10.10.3.42' },
  { key: 'name', label: '이름', max: 50, flex: '1 1 100px' },
  { key: 'dept', label: '부서', max: 50, flex: '1 1 110px' },
  { key: 'ext', label: '내선', max: 20, flex: '0 1 80px' },
  { key: 'location', label: '자리', max: 100, flex: '1 1 120px', placeholder: '3층 B-12' },
  { key: 'memo', label: '메모', max: 200, flex: '2 1 140px', placeholder: '장비, 비고 등' },
];

const SORT_COLUMNS: { key: LedgerSortKey; label: string }[] = [
  { key: 'ip', label: 'IP' },
  { key: 'name', label: '이름' },
  { key: 'dept', label: '부서' },
  { key: 'ext', label: '내선' },
  { key: 'location', label: '자리' },
  { key: 'memo', label: '메모' },
  { key: 'requestCount', label: '요청' },
  { key: 'updatedAt', label: '최근 수정' },
];
const SORT_STORE = 'itops.ledgerSort';

export default function LedgerPanel() {
  const { notify } = useStaff();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [unregistered, setUnregistered] = useState<Unregistered[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [applied, setApplied] = useState('');
  const [draft, setDraft] = useState<LedgerFields>(EMPTY);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [overwrite, setOverwrite] = useState(true);
  const [editId, setEditId] = useState<number | null>(null);
  const [edit, setEdit] = useState<LedgerFields>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [sort, setSort] = useState<{ key: LedgerSortKey; dir: 'asc' | 'desc' }>({ key: 'dept', dir: 'asc' });

  // 마지막으로 고른 정렬을 기억합니다.
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(SORT_STORE) ?? 'null');
      if (v && SORT_COLUMNS.some((c) => c.key === v.key) && (v.dir === 'asc' || v.dir === 'desc')) setSort(v);
    } catch {
      // 저장값이 깨졌으면 기본 정렬
    }
  }, []);

  const toggleSort = (key: LedgerSortKey) => {
    const next = { key, dir: sort.key === key && sort.dir === 'asc' ? ('desc' as const) : ('asc' as const) };
    setSort(next);
    localStorage.setItem(SORT_STORE, JSON.stringify(next));
  };

  const load = useCallback(async () => {
    try {
      const data = await api<{ entries: Entry[]; unregistered: Unregistered[] }>(`/api/staff/ledger?${new URLSearchParams({ q: applied })}`);
      setEntries(data.entries);
      setUnregistered(data.unregistered);
      setError('');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoaded(true);
    }
  }, [applied]);

  useEffect(() => {
    load();
    const onRefresh = () => load();
    window.addEventListener('itops:refresh', onRefresh);
    return () => window.removeEventListener('itops:refresh', onRefresh);
  }, [load]);

  const parsed = useMemo(() => parseLedgerText(bulkText), [bulkText]);
  const existingIps = useMemo(() => new Set(entries.map((e) => e.ip)), [entries]);
  const suggestions = entries.filter((e) => e.suggestion);
  const sorted = useMemo(() => sortLedger(entries, sort.key, sort.dir), [entries, sort]);

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      notify(done);
      await load();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const addRows = (rows: LedgerFields[], ow: boolean) =>
    api<{ added: number; updated: number; skipped: number }>('/api/staff/ledger', { method: 'POST', json: { rows, overwrite: ow } });

  const submitBulk = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await addRows(parsed.rows, overwrite);
      notify(`새로 ${r.added}건, 고침 ${r.updated}건${r.skipped ? `, 건너뜀 ${r.skipped}건` : ''} 반영했어요.`);
      setBulkText('');
      setBulkOpen(false);
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const save = (id: number, fields: LedgerFields, done = '관리대장을 고쳤어요.') =>
    act(() => api(`/api/staff/ledger/${id}`, { method: 'PATCH', json: fields }), done);

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <h1 style={{ fontSize: 24 }}>관리대장</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            자리마다 IP·이름·부서·내선·자리를 등록해 두면, 그 PC에서 요청할 때 요청자 정보가 자동으로 채워져요.
          </p>
        </div>
        <div className="row">
          <a className="btn sm" href="/api/staff/ledger/export" style={{ textDecoration: 'none' }}>
            엑셀(CSV)로 내려받기
          </a>
          <button type="button" className="btn sm primary" aria-expanded={bulkOpen} onClick={() => setBulkOpen(!bulkOpen)}>
            여러 줄 한꺼번에 등록
          </button>
        </div>
      </div>

      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}

      {bulkOpen && (
        <section className="card stack">
          <h2 style={{ fontSize: 17 }}>여러 줄 한꺼번에 등록</h2>
          <p className="muted small" style={{ margin: 0 }}>
            엑셀에서 <b>{LEDGER_COLUMNS.join(' · ')}</b> 순서로 된 칸을 복사해 아래에 붙여 넣으세요. 쉼표로 나눈 CSV도 됩니다. 첫 줄이 제목이면 건너뛰어요.
            내선·자리·메모는 비워도 됩니다.
          </p>
          <textarea
            className="textarea"
            rows={8}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={'10.10.3.42\t김민지\t재무팀\t3412\t3층 B-12\n10.10.3.43\t이서준\t재무팀\t3413\t3층 B-13'}
            style={{ fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 13 }}
          />
          {bulkText.trim() && (
            <>
              <div className="row small">
                <b>{parsed.rows.length}줄 읽음</b>
                <span className="muted">
                  새 IP {parsed.rows.filter((r) => !existingIps.has(r.ip)).length}건 · 이미 있는 IP {parsed.rows.filter((r) => existingIps.has(r.ip)).length}건
                </span>
              </div>
              {parsed.errors.length > 0 && (
                <ul className="alert error small" style={{ margin: 0, paddingLeft: 30, fontWeight: 500 }}>
                  {parsed.errors.slice(0, 10).map((e, i) => (
                    <li key={i}>
                      {e.line}번째 줄: {e.message}
                    </li>
                  ))}
                  {parsed.errors.length > 10 && <li>외 {parsed.errors.length - 10}건</li>}
                </ul>
              )}
              {parsed.rows.length > 0 && (
                <div className="table-wrap" style={{ maxHeight: 260, overflowY: 'auto' }}>
                  <table className="table small">
                    <thead>
                      <tr>
                        <th scope="col">구분</th>
                        {LEDGER_COLUMNS.map((c) => (
                          <th key={c} scope="col">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {parsed.rows.slice(0, 200).map((r) => (
                        <tr key={r.ip}>
                          <td>{existingIps.has(r.ip) ? (overwrite ? '고침' : '건너뜀') : '새로'}</td>
                          <td>{r.ip}</td>
                          <td>{r.name}</td>
                          <td>{r.dept}</td>
                          <td>{r.ext}</td>
                          <td>{r.location}</td>
                          <td>{r.memo}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="row">
                <label className="row small" style={{ gap: 6 }}>
                  <input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />
                  이미 있는 IP는 붙여 넣은 내용으로 바꾸기
                </label>
                <button type="button" className="btn primary" disabled={busy || !parsed.rows.length} onClick={submitBulk} style={{ marginLeft: 'auto' }}>
                  {parsed.rows.length}줄 등록
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {suggestions.length > 0 && (
        <section className="table-wrap">
          <h2 style={{ fontSize: 17, padding: '16px 20px 4px' }}>직원이 다르게 적은 정보 {suggestions.length}건</h2>
          <p className="muted small" style={{ margin: 0, padding: '0 20px 10px' }}>
            관리대장을 고친 뒤 이 IP에서 들어온 요청의 요청자 정보가 관리대장과 달라요. 맞으면 반영하고, 잠깐 자리를 빌린 경우 등은 그대로 두세요.
          </p>
          <table className="table" style={{ minWidth: 720 }}>
            <thead>
              <tr>
                <th scope="col">IP</th>
                <th scope="col">관리대장</th>
                <th scope="col">직원이 적은 정보</th>
                <th scope="col">요청</th>
                <th scope="col" style={{ width: 190 }}>처리</th>
              </tr>
            </thead>
            <tbody>
              {suggestions.map((e) => {
                const s = e.suggestion!;
                return (
                  <tr key={e.id}>
                    <th scope="row">{e.ip}</th>
                    <td className="muted">{[e.name, e.dept, e.ext && `내선 ${e.ext}`, e.location].filter(Boolean).join(' · ') || '-'}</td>
                    <td>
                      {s.fields.map((f) => (
                        <div key={f}>
                          <span className="muted">{FIELD_LABEL[f]}</span> <b>{s[f]}</b>
                        </div>
                      ))}
                    </td>
                    <td className="small">
                      {s.number}
                      <div className="muted">{shortDateTime(s.at)}</div>
                    </td>
                    <td>
                      <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                        <button
                          type="button"
                          className="btn sm primary"
                          disabled={busy}
                          onClick={() => {
                            const next = { ...e };
                            s.fields.forEach((f) => (next[f] = s[f]));
                            save(e.id, next, `${e.ip} 관리대장에 반영했어요.`);
                          }}
                        >
                          반영
                        </button>
                        <button
                          type="button"
                          className="btn sm"
                          disabled={busy}
                          onClick={() => act(() => api(`/api/staff/ledger/${e.id}`, { method: 'PATCH', json: { dismiss: true } }), '그대로 두었어요.')}
                        >
                          그대로 두기
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {unregistered.length > 0 && (
        <details className="table-wrap">
          <summary style={{ padding: '14px 20px', cursor: 'pointer', fontWeight: 700 }}>
            요청은 들어왔지만 관리대장에 없는 IP {unregistered.length}개 <span className="muted small" style={{ fontWeight: 400 }}>(최근 90일)</span>
          </summary>
          <table className="table" style={{ minWidth: 720 }}>
            <thead>
              <tr>
                <th scope="col">IP</th>
                <th scope="col">마지막 요청자</th>
                <th scope="col">요청</th>
                <th scope="col" style={{ width: 110 }}>등록</th>
              </tr>
            </thead>
            <tbody>
              {unregistered.map((u) => (
                <tr key={u.ip}>
                  <th scope="row">{u.ip}</th>
                  <td>{[u.name, u.dept, u.ext && `내선 ${u.ext}`, u.location].filter(Boolean).join(' · ')}</td>
                  <td className="small">
                    {u.requestCount}건 · 최근 {shortDateTime(u.at)}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn sm"
                      disabled={busy}
                      onClick={() =>
                        act(
                          () => addRows([{ ip: u.ip, name: u.name, dept: u.dept, ext: u.ext, location: u.location, memo: '' }], false),
                          `${u.ip}를 관리대장에 등록했어요.`,
                        )
                      }
                    >
                      이대로 등록
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}

      <section className="table-wrap">
        <form
          className="row"
          style={{ padding: '16px 20px 12px', alignItems: 'flex-end' }}
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await act(() => addRows([draft], false).then((r) => {
              if (r.skipped) throw new Error(`${draft.ip.trim()}는 이미 관리대장에 있어요. 아래 목록에서 고쳐 주세요.`);
            }), '관리대장에 추가했어요.');
            if (ok) setDraft(EMPTY);
          }}
        >
          {FIELDS.map((f) => (
            <label key={f.key} className="field small" style={{ flex: f.flex }}>
              <span>{f.label}</span>
              <input
                className="input"
                value={draft[f.key]}
                maxLength={f.max}
                placeholder={f.placeholder}
                inputMode={f.key === 'ip' || f.key === 'ext' ? 'numeric' : undefined}
                onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
              />
            </label>
          ))}
          <button type="submit" className="btn primary" disabled={busy || !draft.ip.trim()}>
            한 줄 추가
          </button>
        </form>
        <form
          className="row"
          style={{ padding: '0 20px 12px' }}
          onSubmit={(e) => {
            e.preventDefault();
            setApplied(q.trim());
          }}
        >
          <input className="input" style={{ flex: '1 1 240px', height: 38 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="IP, 이름, 부서, 내선, 자리로 찾기" aria-label="관리대장 검색" />
          <button type="submit" className="btn sm">
            찾기
          </button>
          <span className="muted small">{loaded ? `${entries.length}건` : '불러오는 중…'}</span>
        </form>
        <table className="table" style={{ minWidth: 880 }}>
          <thead>
            <tr>
              {SORT_COLUMNS.map((c) => {
                const on = sort.key === c.key;
                return (
                  <th key={c.key} scope="col" aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} style={{ padding: 0 }}>
                    <button
                      type="button"
                      onClick={() => toggleSort(c.key)}
                      title={`${c.label} 기준 ${on && sort.dir === 'asc' ? '내림차순' : '오름차순'} 정렬`}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 4, width: '100%', padding: '10px 12px', border: 'none', background: 'none',
                        font: 'inherit', fontWeight: on ? 700 : 600, color: on ? 'var(--accent)' : 'inherit', whiteSpace: 'nowrap',
                      }}
                    >
                      {c.label}
                      <span aria-hidden="true" style={{ fontSize: 11, opacity: on ? 1 : 0.35 }}>
                        {on ? (sort.dir === 'asc' ? '▲' : '▼') : '▲▼'}
                      </span>
                    </button>
                  </th>
                );
              })}
              <th scope="col" style={{ width: 150 }}>
                <span className="sr-only">고치기</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((e) =>
              editId === e.id ? (
                <tr key={e.id} className="selected">
                  {FIELDS.map((f) => (
                    <td key={f.key}>
                      <input
                        className="input"
                        aria-label={f.label}
                        value={edit[f.key]}
                        maxLength={f.max}
                        style={{ height: 34, minWidth: f.key === 'ext' ? 60 : 90 }}
                        onChange={(ev) => setEdit({ ...edit, [f.key]: ev.target.value })}
                      />
                    </td>
                  ))}
                  <td>{e.requestCount}</td>
                  <td />
                  <td>
                    <div className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
                      <button
                        type="button"
                        className="btn sm primary"
                        disabled={busy || !edit.ip.trim()}
                        onClick={async () => {
                          if (await save(e.id, edit)) setEditId(null);
                        }}
                      >
                        저장
                      </button>
                      <button type="button" className="btn sm ghost" onClick={() => setEditId(null)}>
                        취소
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                <tr key={e.id}>
                  <th scope="row" style={{ fontWeight: 600 }}>
                    {e.ip}
                    {e.suggestion && (
                      <span className="chip st-new" style={{ marginLeft: 6, fontSize: 11 }}>
                        확인 필요
                      </span>
                    )}
                  </th>
                  <td>{e.name}</td>
                  <td>{e.dept}</td>
                  <td>{e.ext}</td>
                  <td>{e.location}</td>
                  <td className="muted small">{e.memo}</td>
                  <td>{e.requestCount}</td>
                  <td className="muted small">
                    {shortDateTime(e.updatedAt)}
                    {e.updatedBy && <div>{e.updatedBy}</div>}
                  </td>
                  <td>
                    <div className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => {
                          setEditId(e.id);
                          setEdit({ ip: e.ip, name: e.name, dept: e.dept, ext: e.ext, location: e.location, memo: e.memo });
                        }}
                      >
                        고치기
                      </button>
                      <button
                        type="button"
                        className="btn sm ghost"
                        disabled={busy}
                        aria-label={`${e.ip} 삭제`}
                        onClick={() => {
                          if (window.confirm(`${e.ip} (${e.name || '이름 없음'})를 관리대장에서 지울까요?`)) {
                            act(() => api(`/api/staff/ledger/${e.id}`, { method: 'DELETE' }), '관리대장에서 지웠어요.');
                          }
                        }}
                      >
                        삭제
                      </button>
                    </div>
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
        {loaded && !entries.length && (
          <p className="empty">{applied ? '찾는 조건에 맞는 줄이 없어요.' : '아직 등록된 자리가 없어요. 위에서 한 줄씩 추가하거나 엑셀에서 붙여 넣어 등록하세요.'}</p>
        )}
      </section>
    </div>
  );
}
