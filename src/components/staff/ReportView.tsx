'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { STATUS_LABEL, STATUSES, type Status } from '@/lib/constants';
import { isoDate, minutesText, shiftDay } from '@/lib/format';
import { toCsv } from '@/lib/ledger-shared';
import { BarList, DailyChart, Stat } from './Charts';
import { DayRequestTable, HourlySection, type Daily } from './DailyParts';

type Group = { name: string; count: number; resolved: number; avgResolveMin: number | null };
type Report = {
  from: string;
  to: string;
  totals: {
    created: number; resolved: number; open: number; rerequested: number; avgTakeMin: number | null; avgResolveMin: number | null;
    workMinutes: number; ratingAvg: number | null; ratingCount: number;
  };
  byStatus: { status: Status; count: number }[];
  byType: Group[];
  byDept: Group[];
  byStaff: { name: string; handled: number; resolved: number; avgTakeMin: number | null; avgResolveMin: number | null; workMinutes: number; ratingAvg: number | null }[];
  repeatIps: { ip: string; count: number; name: string; dept: string; location: string; types: string }[];
  daily: { date: string; created: number; resolved: number }[];
};

/** 한국 날짜 기준 기간 프리셋 */
function presets(): { id: string; label: string; from: string; to: string }[] {
  const today = isoDate(new Date());
  const [y, m] = today.split('-').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  const lastDay = (yy: number, mm: number) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  const minus = (days: number) => isoDate(new Date(Date.now() - days * 86400000));
  const q = Math.floor((m - 1) / 3);
  const yesterday = shiftDay(today, -1);
  return [
    { id: 'today', label: '오늘', from: today, to: today },
    { id: 'yesterday', label: '어제', from: yesterday, to: yesterday },
    { id: 'month', label: '이번 달', from: `${y}-${pad(m)}-01`, to: today },
    { id: 'prev', label: '지난달', from: `${py}-${pad(pm)}-01`, to: `${py}-${pad(pm)}-${pad(lastDay(py, pm))}` },
    { id: 'week', label: '최근 7일', from: minus(6), to: today },
    { id: 'quarter', label: '이번 분기', from: `${y}-${pad(q * 3 + 1)}-01`, to: today },
    { id: 'year', label: '올해', from: `${y}-01-01`, to: today },
  ];
}

function pct(a: number, b: number): string {
  return b ? `${Math.round((a / b) * 100)}%` : '-';
}

export default function ReportView() {
  const [range, setRange] = useState(() => {
    const p = presets()[0];
    return { from: p.from, to: p.to };
  });
  const [form, setForm] = useState(range);
  const [r, setR] = useState<Report | null>(null);
  const [daily, setDaily] = useState<Daily | null>(null);
  const single = !!r && r.from === r.to && daily?.date === r.from;
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rep, day] = await Promise.all([
        api<Report>(`/api/staff/report?${new URLSearchParams(range)}`),
        range.from === range.to ? api<Daily>(`/api/staff/daily?date=${range.from}`) : Promise.resolve(null),
      ]);
      setR(rep);
      setDaily(day);
      setError('');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    load();
  }, [load]);

  const choose = (from: string, to: string) => {
    setForm({ from, to });
    setRange({ from, to });
  };

  const download = () => {
    if (!r) return;
    const t = r.totals;
    const blocks: string[] = [];
    const add = (title: string, header: string[], rows: (string | number | null)[][]) =>
      blocks.push(toCsv([title], []).replace(/^\uFEFF/, '') + toCsv(header, rows).replace(/^\uFEFF/, ''));
    add(`IT 요청 처리 보고서 ${r.from} ~ ${r.to}`, ['항목', '값'], [
      ['접수', t.created], ['해결', t.resolved], ['미해결(대기·처리 중)', t.open], ['재요청', t.rerequested],
      ['평균 가져가기까지(분)', t.avgTakeMin], ['평균 해결까지(분)', t.avgResolveMin], ['작업 시간 합계(분)', t.workMinutes],
      ['평균 만족도(5점)', t.ratingAvg], ['만족도 응답 수', t.ratingCount],
    ]);
    add('유형별', ['유형', '접수', '해결', '평균 해결(분)'], r.byType.map((g) => [g.name, g.count, g.resolved, g.avgResolveMin]));
    add('부서별', ['부서', '접수', '해결', '평균 해결(분)'], r.byDept.map((g) => [g.name, g.count, g.resolved, g.avgResolveMin]));
    add('담당자별', ['담당자', '맡은 요청', '해결', '평균 가져가기(분)', '평균 해결(분)', '작업 시간(분)', '평균 만족도'],
      r.byStaff.map((s) => [s.name, s.handled, s.resolved, s.avgTakeMin, s.avgResolveMin, s.workMinutes, s.ratingAvg]));
    add('자주 요청한 자리 (3건 이상)', ['IP', '요청', '이름', '부서', '자리', '유형'], r.repeatIps.map((x) => [x.ip, x.count, x.name, x.dept, x.location, x.types]));
    if (daily && daily.date === r.from && r.from === r.to) {
      add('시간대별', ['시각', '접수', '해결'], daily.hourly.map((h) => [`${Number(h.date)}시`, h.created, h.resolved]));
      add('그날 접수·해결한 요청', ['요청번호', '접수 시각', '유형', '긴급도', '요청자', '부서', '담당자', '상태', '해결 시각', '원인', '조치', '작업(분)'],
        daily.requests.map((x) => [x.number, x.createdAt, x.typeName, x.urgency, x.requesterName, x.requesterDept, x.assigneeName, x.status, x.resolvedAt, x.cause, x.action, x.minutes]));
    } else {
      add('날짜별', ['날짜', '접수', '해결'], r.daily.map((d) => [d.date, d.created, d.resolved]));
    }
    const blob = new Blob(['\uFEFF' + blocks.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = r.from === r.to ? `IT요청_일일보고서_${r.from}.csv` : `IT요청보고서_${r.from}_${r.to}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const t = r?.totals;
  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <h1 style={{ fontSize: 24 }}>{r && r.from === r.to ? `일일 보고서 · ${r.from}` : '보고서'}</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            {r ? (r.from === r.to ? '이날 접수된 요청 기준 (아래 목록은 이날 해결한 요청도 포함)' : `${r.from} ~ ${r.to} 접수된 요청 기준`) : '기간을 골라 요청 처리 결과를 모아 봐요.'}
          </p>
        </div>
        <div className="row no-print">
          <button type="button" className="btn sm" onClick={download} disabled={!r}>
            엑셀(CSV)로 내려받기
          </button>
          <button type="button" className="btn sm" onClick={() => window.print()} disabled={!r}>
            인쇄 · PDF
          </button>
        </div>
      </div>

      <form
        className="row no-print"
        style={{ alignItems: 'flex-end' }}
        onSubmit={(e) => {
          e.preventDefault();
          setRange(form);
        }}
      >
        {presets().map((p) => (
          <button
            key={p.id}
            type="button"
            className="btn sm"
            aria-pressed={range.from === p.from && range.to === p.to}
            style={range.from === p.from && range.to === p.to ? { background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}
            onClick={() => choose(p.from, p.to)}
          >
            {p.label}
          </button>
        ))}
        <label className="field small">
          <span>시작</span>
          <input className="input" type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} style={{ height: 36 }} />
        </label>
        <label className="field small">
          <span>끝</span>
          <input className="input" type="date" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} style={{ height: 36 }} />
        </label>
        <button type="submit" className="btn sm primary" disabled={!form.from || !form.to}>
          보기
        </button>
        {loading && <span className="muted small">불러오는 중…</span>}
      </form>

      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}

      {r && t && (
        <>
          <div className="row" style={{ alignItems: 'stretch' }}>
            <Stat label="접수" value={t.created} sub={`재요청 ${t.rerequested}건`} />
            <Stat label="해결" value={t.resolved} sub={`해결률 ${pct(t.resolved, t.created)} · 남음 ${t.open}건`} />
            <Stat label="평균 가져가기까지" value={minutesText(t.avgTakeMin)} />
            <Stat label="평균 해결까지" value={minutesText(t.avgResolveMin)} sub={`작업 시간 합계 ${minutesText(t.workMinutes)}`} />
            <Stat label="평균 만족도" value={t.ratingAvg === null ? '-' : `${t.ratingAvg}점`} sub={`응답 ${t.ratingCount}건 / 5점 만점`} />
          </div>

          {single && daily ? (
            <HourlySection d={daily} />
          ) : (
            <section className="card stack">
              <h2 style={{ fontSize: 16 }}>날짜별 접수·해결</h2>
              <DailyChart days={r.daily} />
            </section>
          )}
          <p className="muted small" style={{ margin: 0 }}>
            상태: {STATUSES.map((s) => `${STATUS_LABEL[s]} ${r.byStatus.find((x) => x.status === s)?.count ?? 0}건`).join(' · ')}
          </p>

          <div className="split">
            <section className="card main stack">
              <h2 style={{ fontSize: 16 }}>유형별</h2>
              <BarList items={r.byType.map((g) => ({ label: g.name, value: g.count, note: g.avgResolveMin === null ? undefined : `평균 해결 ${minutesText(g.avgResolveMin)}` }))} />
            </section>
            <section className="card side stack">
              <h2 style={{ fontSize: 16 }}>부서별</h2>
              <BarList items={r.byDept.slice(0, 12).map((g) => ({ label: g.name, value: g.count }))} />
              {r.byDept.length > 12 && <p className="muted small" style={{ margin: 0 }}>외 {r.byDept.length - 12}개 부서는 내려받은 파일에 있어요.</p>}
            </section>
          </div>

          <section className="table-wrap">
            <h2 style={{ fontSize: 16, padding: '16px 20px 8px' }}>담당자별</h2>
            <table className="table" style={{ minWidth: 720 }}>
              <thead>
                <tr>
                  <th scope="col">담당자</th>
                  <th scope="col">맡은 요청</th>
                  <th scope="col">해결</th>
                  <th scope="col">평균 가져가기까지</th>
                  <th scope="col">평균 해결까지</th>
                  <th scope="col">작업 시간</th>
                  <th scope="col">평균 만족도</th>
                </tr>
              </thead>
              <tbody>
                {r.byStaff.map((s) => (
                  <tr key={s.name}>
                    <th scope="row">{s.name}</th>
                    <td>{s.handled}건</td>
                    <td>{s.resolved}건</td>
                    <td>{minutesText(s.avgTakeMin)}</td>
                    <td>{minutesText(s.avgResolveMin)}</td>
                    <td>{minutesText(s.workMinutes)}</td>
                    <td>{s.ratingAvg === null ? '-' : `${s.ratingAvg}점`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!r.byStaff.length && <p className="empty">이 기간에 담당자가 맡은 요청이 없어요.</p>}
          </section>

          <section className="table-wrap">
            <h2 style={{ fontSize: 16, padding: '16px 20px 4px' }}>자주 요청한 자리</h2>
            <p className="muted small" style={{ margin: 0, padding: '0 20px 8px' }}>
              이 기간에 같은 IP에서 3건 이상 요청한 곳이에요. 장비 교체나 점검이 필요한지 살펴보세요. 이름·자리는 관리대장 기준이에요.
            </p>
            <table className="table" style={{ minWidth: 720 }}>
              <thead>
                <tr>
                  <th scope="col">IP</th>
                  <th scope="col">요청</th>
                  <th scope="col">이름 · 부서</th>
                  <th scope="col">자리</th>
                  <th scope="col">요청 유형</th>
                </tr>
              </thead>
              <tbody>
                {r.repeatIps.map((x) => (
                  <tr key={x.ip}>
                    <th scope="row">{x.ip}</th>
                    <td>{x.count}건</td>
                    <td>{[x.name, x.dept].filter(Boolean).join(' · ') || <span className="muted">관리대장에 없음</span>}</td>
                    <td>{x.location}</td>
                    <td className="small">{x.types}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!r.repeatIps.length && <p className="empty">3건 이상 요청한 자리가 없어요.</p>}
          </section>
          {single && daily && <DayRequestTable d={daily} />}
        </>
      )}
    </div>
  );
}
