'use client';

import { useState } from 'react';

// 현황·보고서에 쓰는 작은 차트. 색: 접수 = 파랑, 해결 = 주황 (색약 구분 검증된 두 색)
export const SERIES = { created: '#257de0', resolved: '#f47230' } as const;

/** 가로 막대 목록: 한 가지 값의 크기 비교. 이름과 숫자는 글자로 함께 보여 줍니다. */
export function BarList({ items, unit = '건', empty = '자료가 없어요.' }: { items: { label: string; value: number; note?: string }[]; unit?: string; empty?: string }) {
  if (!items.length) return <p className="muted small" style={{ margin: 0 }}>{empty}</p>;
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
      {items.map((i) => (
        <li key={i.label} style={{ display: 'grid', gridTemplateColumns: 'minmax(80px, 34%) 1fr auto', alignItems: 'center', gap: 10, fontSize: 13 }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={i.label}>
            {i.label}
          </span>
          <span style={{ height: 12, background: 'var(--line-soft)', borderRadius: 4, overflow: 'hidden' }} aria-hidden="true">
            <span style={{ display: 'block', height: '100%', width: `${(i.value / max) * 100}%`, minWidth: i.value ? 3 : 0, background: SERIES.created, borderRadius: '0 4px 4px 0' }} />
          </span>
          <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
            {i.value.toLocaleString()}
            {unit}
            {i.note && <span className="muted" style={{ fontWeight: 400 }}> · {i.note}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** 날짜별 접수·해결 건수 묶음 막대. 막대에 마우스를 올리면 숫자가 보여요. */
export function DailyChart({
  days,
  height = 140,
  label = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`,
  every,
}: {
  days: { date: string; created: number; resolved: number }[];
  height?: number;
  /** 가로축 글자. 기본은 날짜(12/17), 시간대 차트는 '9시' 등 */
  label?: (key: string) => string;
  /** 가로축 글자를 몇 칸마다 쓸지 */
  every?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  if (!days.length) return null;
  const max = Math.max(1, ...days.map((d) => Math.max(d.created, d.resolved)));
  const step = max <= 5 ? 1 : Math.ceil(max / 4);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step);
  const labelEvery = every ?? Math.ceil(days.length / 10);
  const h = days[hover ?? -1];
  return (
    <figure style={{ margin: 0 }}>
      <div className="row small" style={{ gap: 14, marginBottom: 8 }}>
        <Legend color={SERIES.created} label="접수" />
        <Legend color={SERIES.resolved} label="해결" />
        <span className="muted" style={{ marginLeft: 'auto', minHeight: 20 }} aria-live="polite">
          {h ? `${label(h.date)} · 접수 ${h.created}건 · 해결 ${h.resolved}건` : ''}
        </span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '28px 1fr', gap: 6 }}>
        <div style={{ position: 'relative', height }} aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} className="muted" style={{ position: 'absolute', right: 0, bottom: `${(t / top) * 100}%`, transform: 'translateY(50%)', fontSize: 11 }}>
              {t}
            </span>
          ))}
        </div>
        <div>
          <div
            role="img"
            aria-label={`날짜별 접수·해결 건수. 접수 합계 ${days.reduce((a, d) => a + d.created, 0)}건, 해결 합계 ${days.reduce((a, d) => a + d.resolved, 0)}건`}
            style={{ position: 'relative', height, display: 'flex', alignItems: 'flex-end', gap: 2, borderBottom: '1px solid var(--field)' }}
            onMouseLeave={() => setHover(null)}
          >
            {ticks.slice(1).map((t) => (
              <span key={t} aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, bottom: `${(t / top) * 100}%`, borderTop: '1px solid var(--line-soft)' }} />
            ))}
            {days.map((d, i) => (
              <div
                key={d.date}
                onMouseEnter={() => setHover(i)}
                style={{
                  position: 'relative', flex: 1, height: '100%', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 2,
                  background: hover === i ? 'var(--accent-tint)' : 'transparent', borderRadius: 4,
                }}
              >
                {(['created', 'resolved'] as const).map((k) => (
                  <span
                    key={k}
                    style={{
                      width: '40%', maxWidth: 14, height: `${(d[k] / top) * 100}%`, minHeight: d[k] ? 2 : 0,
                      background: SERIES[k], borderRadius: '4px 4px 0 0',
                    }}
                  />
                ))}
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 2, marginTop: 4 }} aria-hidden="true">
            {days.map((d, i) => (
              <span key={d.date} className="muted" style={{ flex: 1, textAlign: 'center', fontSize: 11, whiteSpace: 'nowrap', overflow: 'visible' }}>
                {i % labelEvery === 0 || i === days.length - 1 ? label(d.date) : ''}
              </span>
            ))}
          </div>
        </div>
      </div>
    </figure>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="row" style={{ gap: 6 }}>
      <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: color }} />
      {label}
    </span>
  );
}

/** 큰 숫자 하나 */
export function Stat({ label, value, sub, tone }: { label: string; value: string | number; sub?: string; tone?: 'warn' }) {
  return (
    <div className="card" style={{ padding: '14px 16px', flex: '1 1 150px', minWidth: 0 }}>
      <div className="muted small">{label}</div>
      <div style={{ fontSize: 26, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: tone === 'warn' ? 'var(--warn)' : 'var(--ink)' }}>{value}</div>
      {sub && <div className="muted small">{sub}</div>}
    </div>
  );
}
