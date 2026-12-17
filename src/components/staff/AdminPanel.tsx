'use client';

import { useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { ROLE_LABEL, URGENCIES, URGENCY_LABEL, type Role, type Urgency } from '@/lib/constants';
import { useStaff } from './StaffShell';

type Account = { id: number; loginId: string; name: string; role: Role; active: boolean; openCount: number };
type RType = { id: number; name: string; description: string; defaultUrgency: Urgency; sortOrder: number; active: boolean };
type Dept = { id: number; name: string; floor: string };

export default function AdminPanel() {
  const { notify } = useStaff();
  const [staff, setStaff] = useState<Account[]>([]);
  const [types, setTypes] = useState<RType[]>([]);
  const [depts, setDepts] = useState<Dept[]>([]);
  const [error, setError] = useState('');
  const [newStaff, setNewStaff] = useState({ loginId: '', name: '', password: '', role: 'agent' });
  const [newType, setNewType] = useState({ name: '', description: '', defaultUrgency: 'normal' });
  const [newDept, setNewDept] = useState({ name: '', floor: '' });

  useEffect(() => {
    Promise.all([
      api<{ staff: Account[] }>('/api/admin/staff'),
      api<{ types: RType[] }>('/api/admin/types'),
      api<{ departments: Dept[] }>('/api/admin/departments'),
    ])
      .then(([s, t, d]) => {
        setStaff(s.staff);
        setTypes(t.types);
        setDepts(d.departments);
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);

  const run = async <T,>(fn: () => Promise<T>, apply: (v: T) => void, done?: string) => {
    setError('');
    try {
      apply(await fn());
      if (done) notify(done);
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    }
  };

  const patchStaff = (id: number, body: Record<string, unknown>, done?: string) =>
    run(() => api<{ staff: Account[] }>(`/api/admin/staff/${id}`, { method: 'PATCH', json: body }), (v) => setStaff(v.staff), done);
  const patchType = (id: number, body: Record<string, unknown>) =>
    run(() => api<{ types: RType[] }>(`/api/admin/types/${id}`, { method: 'PATCH', json: body }), (v) => setTypes(v.types));

  const moveType = async (i: number, dir: -1 | 1) => {
    const a = types[i];
    const b = types[i + dir];
    if (!a || !b) return;
    await patchType(a.id, { sortOrder: b.sortOrder === a.sortOrder ? a.sortOrder + dir : b.sortOrder });
    await patchType(b.id, { sortOrder: a.sortOrder });
  };

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div>
        <h1 style={{ fontSize: 24 }}>권한관리</h1>
        <p className="muted" style={{ margin: '4px 0 0' }}>
          담당자 계정과 역할, 직원 화면에 보이는 요청 유형과 부서 목록을 관리해요. 이름과 아이디는 칸을 눌러 고치면 바로 저장돼요.
        </p>
      </div>
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}

      <section className="table-wrap">
        <div className="row" style={{ justifyContent: 'space-between', padding: '16px 20px 10px' }}>
          <h2 style={{ fontSize: 17 }}>담당자 계정</h2>
        </div>
        <form
          className="row"
          style={{ padding: '0 20px 14px', alignItems: 'flex-end' }}
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await run(
              () => api<{ staff: Account[] }>('/api/admin/staff', { method: 'POST', json: newStaff }),
              (v) => setStaff(v.staff),
              '담당자 계정을 추가했어요.',
            );
            if (ok) setNewStaff({ loginId: '', name: '', password: '', role: 'agent' });
          }}
        >
          <label className="field small" style={{ flex: '1 1 120px' }}>
            <span>이름</span>
            <input className="input" value={newStaff.name} onChange={(e) => setNewStaff({ ...newStaff, name: e.target.value })} />
          </label>
          <label className="field small" style={{ flex: '1 1 140px' }}>
            <span>아이디</span>
            <input className="input" value={newStaff.loginId} autoComplete="off" onChange={(e) => setNewStaff({ ...newStaff, loginId: e.target.value })} />
          </label>
          <label className="field small" style={{ flex: '1 1 140px' }}>
            <span>처음 비밀번호 (8자 이상)</span>
            <input className="input" type="password" autoComplete="new-password" value={newStaff.password} onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })} />
          </label>
          <label className="field small">
            <span>역할</span>
            <select className="select" value={newStaff.role} onChange={(e) => setNewStaff({ ...newStaff, role: e.target.value })}>
              <option value="agent">담당자</option>
              <option value="admin">관리자</option>
            </select>
          </label>
          <button type="submit" className="btn primary" disabled={!newStaff.name.trim() || !newStaff.loginId.trim() || newStaff.password.length < 8}>
            계정 추가
          </button>
        </form>
        <table className="table" style={{ minWidth: 640 }}>
          <thead>
            <tr>
              <th scope="col" style={{ width: '18%' }}>이름</th>
              <th scope="col" style={{ width: '20%' }}>아이디</th>
              <th scope="col" style={{ width: '16%' }}>역할</th>
              <th scope="col" style={{ width: '12%' }}>처리 중</th>
              <th scope="col" style={{ width: '16%' }}>사용 여부</th>
              <th scope="col" style={{ width: '18%' }}>비밀번호</th>
            </tr>
          </thead>
          <tbody>
            {staff.map((s) => (
              <tr key={s.id}>
                <th scope="row" style={{ fontWeight: 600 }}>
                  <input
                    key={s.name}
                    className="input"
                    aria-label={`${s.name} 이름`}
                    defaultValue={s.name}
                    maxLength={50}
                    style={{ height: 36, fontWeight: 600 }}
                    onBlur={async (e) => {
                      const v = e.target.value.trim();
                      if (!v || v === s.name) return void (e.target.value = s.name);
                      if (!(await patchStaff(s.id, { name: v }, '이름을 바꿨어요.'))) e.target.value = s.name;
                    }}
                  />
                </th>
                <td>
                  <input
                    key={s.loginId}
                    className="input"
                    aria-label={`${s.name} 아이디`}
                    defaultValue={s.loginId}
                    maxLength={40}
                    autoComplete="off"
                    style={{ height: 36 }}
                    onBlur={async (e) => {
                      const v = e.target.value.trim();
                      if (!v || v === s.loginId) return void (e.target.value = s.loginId);
                      if (!(await patchStaff(s.id, { loginId: v }, `아이디를 ${v}(으)로 바꿨어요. 다음 로그인부터 새 아이디를 써요.`))) e.target.value = s.loginId;
                    }}
                  />
                </td>
                <td>
                  <select className="select" aria-label={`${s.name} 역할`} value={s.role} onChange={(e) => patchStaff(s.id, { role: e.target.value }, '역할을 바꿨어요.')} style={{ height: 36 }}>
                    <option value="agent">{ROLE_LABEL.agent}</option>
                    <option value="admin">{ROLE_LABEL.admin}</option>
                  </select>
                </td>
                <td>{s.openCount}건</td>
                <td>
                  <button type="button" className="btn sm" aria-pressed={s.active} onClick={() => patchStaff(s.id, { active: !s.active })}>
                    <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 5, background: s.active ? '#1e8a4c' : '#8a93a3' }} />
                    {s.active ? '사용 중' : '사용 안 함'}
                  </button>
                </td>
                <td>
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={() => {
                      const pw = window.prompt(`${s.name} 님의 새 비밀번호 (8자 이상)`);
                      if (pw) patchStaff(s.id, { password: pw }, '비밀번호를 바꿨어요. 그 계정은 다시 로그인해야 해요.');
                    }}
                  >
                    다시 정하기
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="table-wrap">
        <h2 style={{ fontSize: 17, padding: '16px 20px 4px' }}>요청 유형</h2>
        <p className="muted small" style={{ margin: 0, padding: '0 20px 10px' }}>
          직원 화면의 유형 목록에 이 순서대로 보여요. 기본 긴급도는 새 요청에 자동으로 들어갑니다.
        </p>
        <table className="table" style={{ minWidth: 720 }}>
          <thead>
            <tr>
              <th scope="col" style={{ width: '12%' }}>순서</th>
              <th scope="col" style={{ width: '22%' }}>유형</th>
              <th scope="col" style={{ width: '34%' }}>예시 (직원 화면에 보임)</th>
              <th scope="col" style={{ width: '16%' }}>기본 긴급도</th>
              <th scope="col" style={{ width: '16%' }}>표시</th>
            </tr>
          </thead>
          <tbody>
            {types.map((t, i) => (
              <tr key={t.id}>
                <td>
                  <div className="row" style={{ gap: 2, flexWrap: 'nowrap' }}>
                    <button type="button" className="btn ghost sm" aria-label={`${t.name} 위로`} disabled={i === 0} onClick={() => moveType(i, -1)}>
                      ↑
                    </button>
                    <button type="button" className="btn ghost sm" aria-label={`${t.name} 아래로`} disabled={i === types.length - 1} onClick={() => moveType(i, 1)}>
                      ↓
                    </button>
                  </div>
                </td>
                <th scope="row">
                  <input
                    className="input"
                    aria-label="유형 이름"
                    defaultValue={t.name}
                    maxLength={30}
                    style={{ height: 36 }}
                    onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== t.name && patchType(t.id, { name: e.target.value.trim() })}
                  />
                </th>
                <td>
                  <input
                    className="input"
                    aria-label="예시"
                    defaultValue={t.description}
                    maxLength={200}
                    style={{ height: 36 }}
                    onBlur={(e) => e.target.value !== t.description && patchType(t.id, { description: e.target.value })}
                  />
                </td>
                <td>
                  <select className="select" aria-label="기본 긴급도" value={t.defaultUrgency} style={{ height: 36 }} onChange={(e) => patchType(t.id, { defaultUrgency: e.target.value })}>
                    {URGENCIES.map((u) => (
                      <option key={u} value={u}>
                        {URGENCY_LABEL[u]}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <button type="button" className="btn sm" aria-pressed={t.active} onClick={() => patchType(t.id, { active: !t.active })}>
                    {t.active ? '보임' : '숨김'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <form
          className="row"
          style={{ padding: '14px 20px', alignItems: 'flex-end', borderTop: '1px solid var(--line-soft)' }}
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await run(() => api<{ types: RType[] }>('/api/admin/types', { method: 'POST', json: newType }), (v) => setTypes(v.types), '유형을 추가했어요.');
            if (ok) setNewType({ name: '', description: '', defaultUrgency: 'normal' });
          }}
        >
          <label className="field small" style={{ flex: '1 1 140px' }}>
            <span>새 유형 이름</span>
            <input className="input" value={newType.name} maxLength={30} onChange={(e) => setNewType({ ...newType, name: e.target.value })} />
          </label>
          <label className="field small" style={{ flex: '2 1 220px' }}>
            <span>예시</span>
            <input className="input" value={newType.description} maxLength={200} onChange={(e) => setNewType({ ...newType, description: e.target.value })} />
          </label>
          <label className="field small">
            <span>기본 긴급도</span>
            <select className="select" value={newType.defaultUrgency} onChange={(e) => setNewType({ ...newType, defaultUrgency: e.target.value })}>
              {URGENCIES.map((u) => (
                <option key={u} value={u}>
                  {URGENCY_LABEL[u]}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="btn" disabled={!newType.name.trim()}>
            유형 추가
          </button>
        </form>
      </section>

      <section className="card">
        <h2 style={{ fontSize: 17, marginBottom: 4 }}>부서 목록</h2>
        <p className="muted small" style={{ margin: '0 0 12px' }}>
          직원이 부서를 입력할 때 이 목록에서 고를 수 있어요.
        </p>
        <div className="row" style={{ marginBottom: 12 }}>
          {depts.map((d) => (
            <span key={d.id} className="row small" style={{ gap: 4, padding: '4px 4px 4px 12px', borderRadius: 999, border: '1px solid var(--line)' }}>
              {d.name}
              {d.floor && <span className="muted">· {d.floor}</span>}
              <button
                type="button"
                className="btn ghost sm"
                aria-label={`${d.name} 삭제`}
                onClick={() => run(() => api<{ departments: Dept[] }>(`/api/admin/departments/${d.id}`, { method: 'DELETE' }), (v) => setDepts(v.departments))}
              >
                삭제
              </button>
            </span>
          ))}
          {!depts.length && <span className="muted small">아직 등록한 부서가 없어요.</span>}
        </div>
        <form
          className="row"
          style={{ alignItems: 'flex-end' }}
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await run(() => api<{ departments: Dept[] }>('/api/admin/departments', { method: 'POST', json: newDept }), (v) => setDepts(v.departments));
            if (ok) setNewDept({ name: '', floor: '' });
          }}
        >
          <label className="field small" style={{ flex: '1 1 160px' }}>
            <span>부서 이름</span>
            <input className="input" value={newDept.name} maxLength={50} onChange={(e) => setNewDept({ ...newDept, name: e.target.value })} />
          </label>
          <label className="field small" style={{ flex: '0 1 120px' }}>
            <span>위치(층)</span>
            <input className="input" value={newDept.floor} maxLength={20} placeholder="예: 3층" onChange={(e) => setNewDept({ ...newDept, floor: e.target.value })} />
          </label>
          <button type="submit" className="btn" disabled={!newDept.name.trim()}>
            부서 추가
          </button>
        </form>
      </section>
    </div>
  );
}
