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

/** 분 → '1시간 20분', '2.5일' */
export function minutesText(min: number | null | undefined): string {
  if (min === null || min === undefined) return '-';
  if (min < 1) return '1분 미만';
  const total = Math.round(min);
  if (total < 60) return `${total}분`;
  if (total < 60 * 24) {
    const h = Math.floor(total / 60);
    const m = total % 60;
    return m ? `${h}시간 ${m}분` : `${h}시간`;
  }
  return `${(min / 60 / 24).toFixed(1)}일`;
}

/** '2026-12-17'에서 n일 앞뒤 날짜 */
export function shiftDay(day: string, n: number): string {
  const d = new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000);
  return d.toISOString().slice(0, 10);
}
