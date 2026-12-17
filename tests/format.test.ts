import { describe, expect, it } from 'vitest';
import { elapsed, fileSize, minutesText, shiftDay, shortDateTime } from '@/lib/format';
import { formatRequestNumber } from '@/lib/requests';

describe('formatRequestNumber', () => {
  it('IT-연도-네 자리 번호', () => {
    expect(formatRequestNumber(2026, 1)).toBe('IT-2026-0001');
    expect(formatRequestNumber(2026, 143)).toBe('IT-2026-0143');
    expect(formatRequestNumber(2027, 12345)).toBe('IT-2027-12345');
  });
});

describe('shortDateTime', () => {
  it('한국 시간 기준 월/일 시:분', () => {
    expect(shortDateTime('2026-12-16T05:20:00Z')).toBe('12/16 14:20');
    expect(shortDateTime('2026-12-31T15:05:00Z')).toBe('01/01 00:05');
    expect(shortDateTime(null)).toBe('');
  });
});

describe('elapsed', () => {
  const now = Date.parse('2026-12-16T08:00:00Z');
  it('경과 시간을 짧게 보여 줍니다', () => {
    expect(elapsed('2026-12-16T07:59:40Z', now)).toBe('방금');
    expect(elapsed('2026-12-16T07:57:00Z', now)).toBe('3분');
    expect(elapsed('2026-12-16T05:55:00Z', now)).toBe('2시간 5분');
    expect(elapsed('2026-12-16T06:00:00Z', now)).toBe('2시간');
    expect(elapsed('2026-12-14T08:00:00Z', now)).toBe('2일');
  });
});

describe('fileSize', () => {
  it('바이트를 읽기 쉽게', () => {
    expect(fileSize(500)).toBe('500B');
    expect(fileSize(248 * 1024)).toBe('248KB');
    expect(fileSize(3.5 * 1024 * 1024)).toBe('3.5MB');
  });
});

describe('minutesText', () => {
  it('분을 읽기 쉬운 말로 바꿉니다', () => {
    expect(minutesText(null)).toBe('-');
    expect(minutesText(0.4)).toBe('1분 미만');
    expect(minutesText(45)).toBe('45분');
    expect(minutesText(119.7)).toBe('2시간');
    expect(minutesText(80)).toBe('1시간 20분');
    expect(minutesText(60 * 36)).toBe('1.5일');
  });
});

describe('shiftDay', () => {
  it('달과 해를 넘겨 날짜를 옮깁니다', () => {
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
  });
});
