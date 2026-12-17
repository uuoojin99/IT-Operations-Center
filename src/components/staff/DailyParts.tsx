'use client';

import { STATUS_LABEL, URGENCY_LABEL, type Status, type Urgency } from '@/lib/constants';
import { minutesText, shortDateTime } from '@/lib/format';
import { DailyChart, Stat } from './Charts';

export type Daily = {
  date: string;
  counts: { created: number; resolved: number; closed: number; open: number; workMinutes: number; ratingAvg: number | null };
  hourly: { date: string; created: number; resolved: number }[];
  requests: {
    id: number; number: string; createdAt: string; typeName: string; urgency: Urgency; requesterName: string; requesterDept: string;
    assigneeName: string | null; status: Status; resolvedAt: string | null; cause: string | null; action: string | null; minutes: number | null;
  }[];
};

const hourLabel = (h: string) => `${Number(h)}시`;

export function DailyStats({ d }: { d: Daily }) {
  const c = d.counts;
  return (
    <div className="row" style={{ alignItems: 'stretch' }}>
      <Stat label="접수" value={c.created} sub={c.open ? `아직 처리 전·중 ${c.open}건` : '모두 처리 시작'} tone={c.open ? 'warn' : undefined} />
      <Stat label="해결" value={c.resolved} sub={`작업 시간 ${minutesText(c.workMinutes)}`} />
      <Stat label="종료(확인 완료)" value={c.closed} sub={c.ratingAvg === null ? '만족도 응답 없음' : `평균 만족도 ${c.ratingAvg}점`} />
    </div>
  );
}

export function HourlySection({ d }: { d: Daily }) {
  return (
    <section className="card stack">
      <h2 style={{ fontSize: 16 }}>시간대별 접수·해결</h2>
      <DailyChart days={d.hourly} label={hourLabel} every={1} height={130} />
    </section>
  );
}

export function DayRequestTable({ d, title = '그날 접수·해결한 요청' }: { d: Daily; title?: string }) {
  return (
    <section className="table-wrap">
      <h2 style={{ fontSize: 16, padding: '16px 20px 4px' }}>
        {title} {d.requests.length}건
      </h2>
      <p className="muted small" style={{ margin: 0, padding: '0 20px 8px' }}>
        이날 접수했거나 이날 해결한 요청이에요.
      </p>
      {d.requests.length ? (
        <table className="table" style={{ minWidth: 880 }}>
          <thead>
            <tr>
              <th scope="col">접수</th>
              <th scope="col">요청</th>
              <th scope="col">요청자</th>
              <th scope="col">담당자</th>
              <th scope="col">상태</th>
              <th scope="col">처리 내용</th>
            </tr>
          </thead>
          <tbody>
            {d.requests.map((r) => (
              <tr key={r.id}>
                <td className="small" style={{ whiteSpace: 'nowrap' }}>
                  {shortDateTime(r.createdAt)}
                  <div className="muted">{r.number}</div>
                </td>
                <td>
                  <span className={`urg urg-${r.urgency}`}>{URGENCY_LABEL[r.urgency]}</span> {r.typeName}
                </td>
                <td className="small">
                  {r.requesterName}
                  <div className="muted">{r.requesterDept}</div>
                </td>
                <td className="small">{r.assigneeName ?? <span className="muted">배정 전</span>}</td>
                <td className="small">
                  <span className={`chip st-${r.status}`}>{STATUS_LABEL[r.status]}</span>
                  {r.resolvedAt && <div className="muted">해결 {shortDateTime(r.resolvedAt)}</div>}
                </td>
                <td className="small" style={{ maxWidth: 280 }}>
                  {r.cause ? (
                    <>
                      <b>{r.cause}</b> · {r.action}
                      {r.minutes ? <span className="muted"> ({minutesText(r.minutes)})</span> : null}
                    </>
                  ) : (
                    <span className="muted">-</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="empty">이날 접수하거나 해결한 요청이 없어요.</p>
      )}
    </section>
  );
}
