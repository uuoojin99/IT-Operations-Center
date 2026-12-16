// 화면에 보여 줄 날짜·시간 형식 (브라우저와 서버 모두에서 씀)

const TZ = 'Asia/Seoul';

function parts(iso: string) {
  const d = new Date(iso);
  const f = new Intl.DateTimeFormat('ko-KR', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d);
  const get = (t: string) => f.find((p) => p.type === t)?.value ?? '';
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour'), min: get('minute') };
}

/** 12/16 14:20 */
export function shortDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const p = parts(iso);
  return `${p.m}/${p.d} ${p.h}:${p.min}`;
}

/** 2026-12-16 */
export function isoDate(d: Date): string {
  const p = parts(d.toISOString());
  return `${p.y}-${p.m}-${p.d}`;
}

/** 지금부터 몇 분/시간/일 전인지: 방금, 3분, 2시간 5분, 1일 */
export function elapsed(iso: string, now: number = Date.now()): string {
  const min = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (min < 1) return '방금';
  if (min < 60) return `${min}분`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 ? `${h}시간 ${min % 60}분` : `${h}시간`;
  return `${Math.floor(h / 24)}일`;
}

export function minutesSince(iso: string, now: number = Date.now()): number {
  return Math.floor((now - new Date(iso).getTime()) / 60000);
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}
