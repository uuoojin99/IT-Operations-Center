'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { DELAY_MINUTES, URGENCY_LABEL, type Urgency } from '@/lib/constants';
import { elapsed, isoDate, shiftDay, shortDateTime } from '@/lib/format';
import { BarList, DailyChart, Stat } from './Charts';
import { DailyStats, DayRequestTable, HourlySection, type Daily } from './DailyParts';

type Board = {
  counts: { waiting: number; delayed: number; inProgress: number; awaitingConfirm: number; todayCreated: number; todayResolved: number; todayClosed: number };
  staff: { id: number; name: string; inProgress: number; todayResolved: number }[];
  openByType: { name: string; count: number }[];
  oldestWaiting: { id: number; number: string; typeName: string; urgency: Urgency; requesterName: string; requesterDept: string; createdAt: string }[];
  daily: { date: string; created: number; resolved: number }[];
};

export default function StatusBoard() {
  const [b, setB] = useState<Board | null>(null);
  const [error, setError] = useState('');
  const [at, setAt] = useState('');
  const [day, setDay] = useState(() => isoDate(new Date()));
  const [daily, setDaily] = useState<Daily | null>(null);
  const [dailyError, setDailyError] = useState('');

  const loadDaily = useCallback(async () => {
    try {
      setDaily(await api<Daily>(`/api/staff/daily?date=${day}`));
      setDailyError('');
    } catch (e) {
      setDailyError(errorMessage(e));
    }
  }, [day]);

  const load = useCallback(async () => {
    loadDaily();
    try {
      setB(await api<Board>('/api/staff/status'));
      setAt(new Date().toISOString());
      setError('');
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [loadDaily]);

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    const onRefresh = () => load();
    window.addEventListener('itops:refresh', onRefresh);
    return () => {
      clearInterval(t);
      window.removeEventListener('itops:refresh', onRefresh);
    };
  }, [load]);

  const c = b?.counts;
  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <h1 style={{ fontSize: 24 }}>현황</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>지금 쌓인 요청과 오늘 처리한 양이에요. 30초마다 새로 읽어요.</p>
        </div>
        <span className="muted small">{at && `${shortDateTime(at)} 기준`}</span>
      </div>
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {!b ? (
        !error && <p className="muted">불러오는 중…</p>
      ) : (
        <>
          <div className="row" style={{ alignItems: 'stretch' }}>
            <Stat label="접수 대기" value={c!.waiting} sub={c!.delayed ? `${DELAY_MINUTES}분 넘게 대기 ${c!.delayed}건` : '지연 없음'} tone={c!.delayed ? 'warn' : undefined} />
            <Stat label="처리 중" value={c!.inProgress} />
            <Stat label="요청자 확인 대기" value={c!.awaitingConfirm} />
            <Stat label="오늘 접수" value={c!.todayCreated} />
            <Stat label="오늘 해결" value={c!.todayResolved} sub={`종료 ${c!.todayClosed}건`} />
          </div>

          <div className="split">
            <section className="card main stack">
              <h2 style={{ fontSize: 16 }}>최근 14일 접수·해결</h2>
              <DailyChart days={b.daily} />
            </section>
            <section className="card side stack">
              <h2 style={{ fontSize: 16 }}>오래 기다린 요청</h2>
              {b.oldestWaiting.length ? (
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
                  {b.oldestWaiting.map((r) => (
                    <li key={r.id} className="small">
                      <div className="row" style={{ gap: 6 }}>
                        <span className={`urg urg-${r.urgency}`}>{URGENCY_LABEL[r.urgency]}</span>
                        <b>{r.typeName}</b>
                        <span className="muted" style={{ marginLeft: 'auto' }}>{elapsed(r.createdAt)} 대기</span>
                      </div>
                      <div className="muted">
                        {r.number} · {r.requesterName} · {r.requesterDept}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small" style={{ margin: 0 }}>기다리는 요청이 없어요.</p>
              )}
              <Link href="/staff/inbox" className="small">
                접수함으로 가기
              </Link>
            </section>
          </div>

          <div className="split">
            <section className="card main stack">
              <h2 style={{ fontSize: 16 }}>담당자별 처리 중</h2>
              <BarList items={b.staff.map((s) => ({ label: s.name, value: s.inProgress, note: `오늘 해결 ${s.todayResolved}` }))} empty="사용 중인 담당자가 없어요." />
            </section>
            <section className="card side stack">
              <h2 style={{ fontSize: 16 }}>유형별 남은 요청</h2>
              <BarList items={b.openByType.map((t) => ({ label: t.name, value: t.count }))} empty="남은 요청이 없어요." />
            </section>
          </div>

          <section className="stack" style={{ gap: 14, marginTop: 8 }} aria-label="일일 현황">
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
              <div>
                <h2 style={{ fontSize: 20 }}>일일 현황</h2>
                <p className="muted small" style={{ margin: '2px 0 0' }}>하루를 골라 그날 접수·해결한 요청과 시간대별 흐름을 봐요.</p>
              </div>
              <div className="row">
                <button type="button" className="btn sm" onClick={() => setDay(shiftDay(day, -1))}>
                  ◀ 전날
                </button>
                <input className="input" type="date" aria-label="날짜" value={day} max={isoDate(new Date())} onChange={(e) => e.target.value && setDay(e.target.value)} style={{ height: 36, width: 160 }} />
                <button
                  type="button"
                  className="btn sm"
                  disabled={day >= isoDate(new Date())}
                  onClick={() => setDay(shiftDay(day, 1))}
                >
                  다음날 ▶
                </button>
                <button type="button" className="btn sm" onClick={() => setDay(isoDate(new Date()))} disabled={day === isoDate(new Date())}>
                  오늘
                </button>
              </div>
            </div>
            {dailyError && <p className="alert error">{dailyError}</p>}
            {daily && daily.date === day && (
              <>
                <DailyStats d={daily} />
                <HourlySection d={daily} />
                <DayRequestTable d={daily} />
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
