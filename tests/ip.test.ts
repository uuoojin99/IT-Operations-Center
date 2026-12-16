import { describe, expect, it } from 'vitest';
import { clientIp, normalizeIp } from '@/lib/ip';

describe('clientIp', () => {
  it('Nginx가 넣은 X-Real-IP를 먼저 씁니다', () => {
    const h = new Headers({ 'x-real-ip': '10.10.3.42', 'x-forwarded-for': '1.2.3.4, 10.10.3.42' });
    expect(clientIp(h)).toBe('10.10.3.42');
  });

  it('X-Real-IP가 없으면 X-Forwarded-For의 첫 주소를 씁니다', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '10.10.5.1, 127.0.0.1' }))).toBe('10.10.5.1');
  });

  it('헤더가 없으면 빈 문자열', () => {
    expect(clientIp(new Headers())).toBe('');
  });
});

describe('normalizeIp', () => {
  it('IPv4가 IPv6 형식으로 오면 IPv4로 바꿉니다', () => {
    expect(normalizeIp('::ffff:10.10.3.42')).toBe('10.10.3.42');
    expect(normalizeIp('::1')).toBe('127.0.0.1');
  });

  it('IP가 아닌 값은 버립니다', () => {
    expect(normalizeIp('<script>')).toBe('');
    expect(normalizeIp('10.0.0.1; DROP')).toBe('');
  });
});
